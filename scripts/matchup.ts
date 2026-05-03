/**
 * Head-to-head AI matchup: Expert vs Advanced on 7×7.
 * Expert uses onnxruntime-node for ONNX inference.
 * Run: npx tsx scripts/matchup.ts [--games N]
 */

import * as path from 'path';
import * as ortNode from 'onnxruntime-node';
import { Cell, PlayerColor, Pos, PlayerAction, WallSide } from '@/lib/types';
import { createEmptyBoard, cloneBoard, getInitialPlacements, placingOrder, getPlayerStones } from '@/utils/board';
import { computeAIMove, computeAIPlacement } from '@/lib/ai';
import { getTerritoryMap, calculateScores } from '@/utils/territory';
import { checkGameEnd, determineWinner, playerHasActions } from '@/utils/game';
import { getLegalMoves } from '@/utils/move';
import { getLegalWallActions, placeWall } from '@/utils/wall';
import { boardToTensor, getValidActionMask, decodeNeuralAction, ACTION_SIZE } from '@/lib/ai/neural';

const BOARD_SIZE = 7;
const PLAYERS: PlayerColor[] = ['R', 'B'];
const MODEL_PATH = path.resolve('public/wallgo_7x7.onnx');

const args = process.argv.slice(2);
const gamesIdx = args.indexOf('--games');
const NUM_GAMES = gamesIdx >= 0 && args[gamesIdx + 1] ? parseInt(args[gamesIdx + 1]) : 6;

// ── ONNX session (node runtime) ──

let session: ortNode.InferenceSession | null = null;

async function getSession() {
  if (!session) {
    session = await ortNode.InferenceSession.create(MODEL_PATH);
  }
  return session;
}

async function predictNode(
  board: Cell[][],
  player: PlayerColor,
  opponent: PlayerColor,
  players: PlayerColor[],
) {
  const sess = await getSession();
  const tensor = boardToTensor(board, player, opponent, players);
  // Pad to 10 planes (plane 9 = placement indicator, always 0 during action phase)
  const tensor10 = new Float32Array(10 * 7 * 7);
  tensor10.set(tensor);
  const inputTensor = new ortNode.Tensor('float32', tensor10, [1, 10, 7, 7]);
  const results = await sess.run({ board: inputTensor });

  // Policy output is 833 actions: 49 placement + 784 move. Skip placement offset.
  const PLACE_OFFSET = 49;
  const logPolicy = results['policy'].data as Float32Array;
  const policy = new Float32Array(ACTION_SIZE);
  let maxLog = -Infinity;
  for (let i = 0; i < ACTION_SIZE; i++) {
    const li = logPolicy[PLACE_OFFSET + i];
    if (li > maxLog) maxLog = li;
  }
  let sum = 0;
  for (let i = 0; i < ACTION_SIZE; i++) {
    policy[i] = Math.exp(logPolicy[PLACE_OFFSET + i] - maxLog);
    sum += policy[i];
  }
  for (let i = 0; i < ACTION_SIZE; i++) policy[i] /= sum;

  const value = (results['value'].data as Float32Array)[0];
  return { policy, value };
}

// ── MCTS with node ONNX ──

const CPUCT = 1.0;
const NUM_SIMS = 200;

interface MCTSNode { n: number; w: number; q: number; p: number; }

async function expertMove(
  board: Cell[][],
  player: PlayerColor,
  opponent: PlayerColor,
): Promise<PlayerAction | null> {
  const tree = new Map<string, Map<number, MCTSNode>>();
  const validCache = new Map<string, Float32Array>();

  function bk(b: Cell[][], p: PlayerColor): string {
    let k = p as string;
    for (let y = 0; y < b.length; y++)
      for (let x = 0; x < b.length; x++) {
        const c = b[y][x];
        k += (c.stone || '.') + (c.wallTop || '.') + (c.wallLeft || '.');
      }
    return k;
  }

  function validMask(b: Cell[][], p: PlayerColor): Float32Array {
    const k = bk(b, p);
    let m = validCache.get(k);
    if (!m) {
      m = getValidActionMask(b, p, getLegalMoves, getLegalWallActions, cloneBoard);
      validCache.set(k, m);
    }
    return m;
  }

  function apply(b: Cell[][], p: PlayerColor, ai: number): Cell[][] {
    const stones = getPlayerStones(b, p);
    const d = decodeNeuralAction(ai, stones);
    if (!d) return b;
    const nb = cloneBoard(b);
    if (d.from.x !== d.to.x || d.from.y !== d.to.y) {
      nb[d.from.y][d.from.x].stone = null;
      nb[d.to.y][d.to.x].stone = p;
    }
    placeWall(nb, { pos: d.to, side: d.wallSide }, p);
    return nb;
  }

  async function sim(b: Cell[][], cp: PlayerColor, co: PlayerColor, depth: number): Promise<number> {
    if (depth > 50) return 0;

    const m1 = validMask(b, cp);
    const m2 = validMask(b, co);
    let h1 = false, h2 = false;
    for (let i = 0; i < ACTION_SIZE; i++) { if (m1[i] > 0) { h1 = true; break; } }
    for (let i = 0; i < ACTION_SIZE; i++) { if (m2[i] > 0) { h2 = true; break; } }

    if (!h1 && !h2) {
      const t = getTerritoryMap(b, PLAYERS);
      const own = t[player]?.size ?? 0;
      const opp = t[opponent]?.size ?? 0;
      return own > opp ? 1 : opp > own ? -1 : 0;
    }
    if (!h1) return await sim(b, co, cp, depth + 1);

    const sk = bk(b, cp);
    let nm = tree.get(sk);
    if (!nm) {
      const { policy, value } = await predictNode(b, cp, co, PLAYERS);
      let s = 0;
      for (let i = 0; i < ACTION_SIZE; i++) { policy[i] *= m1[i]; s += policy[i]; }
      if (s > 0) for (let i = 0; i < ACTION_SIZE; i++) policy[i] /= s;
      nm = new Map();
      for (let i = 0; i < ACTION_SIZE; i++)
        if (m1[i] > 0) nm.set(i, { n: 0, w: 0, q: 0, p: policy[i] });
      tree.set(sk, nm);
      return cp === player ? value : -value;
    }

    let ba = -1, bu = -Infinity, tn = 0;
    for (const [, nd] of nm) tn += nd.n;
    const sq = Math.sqrt(tn + 1);
    for (const [a, nd] of nm) {
      const u = nd.q + CPUCT * nd.p * sq / (1 + nd.n);
      if (u > bu) { bu = u; ba = a; }
    }
    if (ba === -1) return 0;

    const nb = apply(b, cp, ba);
    const v = await sim(nb, co, cp, depth + 1);

    const nd = nm.get(ba)!;
    const nv = cp === player ? v : -v;
    nd.n++; nd.w += nv; nd.q = nd.w / nd.n;
    return v;
  }

  for (let i = 0; i < NUM_SIMS; i++) await sim(board, player, opponent, 0);

  const rk = bk(board, player);
  const rn = tree.get(rk);
  if (!rn) return null;

  let ba = -1, bv = 0;
  for (const [a, nd] of rn) if (nd.n > bv) { bv = nd.n; ba = a; }

  const stones = getPlayerStones(board, player);
  const d = decodeNeuralAction(ba, stones);
  if (!d) return null;
  return { from: d.from, to: d.to, wall: { pos: d.to, side: d.wallSide } };
}

// ── Game simulation ──

async function playGame(expertColor: PlayerColor): Promise<{
  winner: PlayerColor | 'draw';
  scores: Record<string, number>;
  turns: number;
}> {
  const advancedColor = expertColor === 'R' ? 'B' : 'R';
  const board = createEmptyBoard(BOARD_SIZE);

  // Fixed placements
  const fixed = getInitialPlacements(BOARD_SIZE, PLAYERS);
  for (const [color, positions] of Object.entries(fixed))
    for (const pos of positions as Pos[])
      board[pos.y][pos.x].stone = color as PlayerColor;

  // Draft placements
  for (const p of placingOrder(PLAYERS, BOARD_SIZE)) {
    const pos = computeAIPlacement(board, p, PLAYERS);
    if (pos) board[pos.y][pos.x].stone = p;
  }

  // Action phase — first mover is whoever didn't place last
  const draftOrder = placingOrder(PLAYERS, BOARD_SIZE);
  let cur: PlayerColor = draftOrder[draftOrder.length - 1] === 'R' ? 'B' : 'R';
  let turns = 0;

  while (turns < 200) {
    if (checkGameEnd(board, PLAYERS)) break;
    if (!playerHasActions(board, cur)) {
      const other = cur === 'R' ? 'B' : 'R';
      if (!playerHasActions(board, other)) break;
      cur = other;
      continue;
    }

    let action: PlayerAction | null;
    if (cur === expertColor) {
      action = await expertMove(board, cur, cur === 'R' ? 'B' : 'R');
      if (!action) action = computeAIMove(board, cur, PLAYERS, 'advanced');
    } else {
      action = computeAIMove(board, cur, PLAYERS, 'advanced');
    }

    if (!action) break;

    if (action.from.x !== action.to.x || action.from.y !== action.to.y) {
      board[action.from.y][action.from.x].stone = null;
      board[action.to.y][action.to.x].stone = cur;
    }
    placeWall(board, action.wall, cur);
    turns++;
    cur = cur === 'R' ? 'B' : 'R';
  }

  const winner = determineWinner(board, PLAYERS);
  const territories = getTerritoryMap(board, PLAYERS);
  const scores = calculateScores(territories, PLAYERS, {});
  return { winner, scores, turns };
}

// ── Main ──

async function main() {
  console.log(`\nExpert vs Advanced — ${NUM_GAMES} games on ${BOARD_SIZE}×${BOARD_SIZE}`);
  console.log('Expert alternates colors each game.\n');

  let ew = 0, aw = 0, dr = 0;

  for (let i = 0; i < NUM_GAMES; i++) {
    const ec: PlayerColor = i % 2 === 0 ? 'R' : 'B';
    const ac = ec === 'R' ? 'B' : 'R';

    process.stdout.write(`  Game ${i + 1}/${NUM_GAMES} [Expert=${ec} Advanced=${ac}] `);
    const t0 = Date.now();
    const r = await playGame(ec);
    const s = ((Date.now() - t0) / 1000).toFixed(1);

    const rs = r.scores['R'] ?? 0;
    const bs = r.scores['B'] ?? 0;

    if (r.winner === 'draw') { dr++; console.log(`→ Draw ${rs}-${bs} (${r.turns}t, ${s}s)`); }
    else if (r.winner === ec) { ew++; console.log(`→ Expert wins ${rs}-${bs} (${r.turns}t, ${s}s)`); }
    else { aw++; console.log(`→ Advanced wins ${rs}-${bs} (${r.turns}t, ${s}s)`); }
  }

  console.log(`\n── Results ──`);
  console.log(`  Expert:   ${ew} wins`);
  console.log(`  Advanced: ${aw} wins`);
  console.log(`  Draws:    ${dr}`);
  console.log(`  Expert win rate: ${((ew / NUM_GAMES) * 100).toFixed(0)}%\n`);
}

main().catch(console.error);
