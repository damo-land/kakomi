/**
 * Pit hybrid (neural policy + deep alpha-beta) vs pure MCTS expert.
 * Run: npx tsx scripts/pit-hybrid.ts [--games N]
 */

import * as path from 'path';
import * as ortNode from 'onnxruntime-node';
import { Cell, PlayerColor, Pos, PlayerAction } from '@/lib/types';
import { createEmptyBoard, cloneBoard, getInitialPlacements, placingOrder, getPlayerStones } from '@/utils/board';
import { computeAIPlacement } from '@/lib/ai';
import { getTerritoryMap, calculateScores } from '@/utils/territory';
import { checkGameEnd, determineWinner, playerHasActions } from '@/utils/game';
import { getLegalMoves } from '@/utils/move';
import { getLegalWallActions, placeWall } from '@/utils/wall';
import { boardToTensor, getValidActionMask, decodeNeuralAction, ACTION_SIZE } from '@/lib/ai/neural';
import { findBestActionFromCandidates } from '@/lib/ai/search';
import { DIFFICULTY_CONFIGS } from '@/lib/ai/types';

const BOARD_SIZE = 7;
const PLAYERS: PlayerColor[] = ['R', 'B'];
const MODEL_PATH = path.resolve('public/wallgo_7x7.onnx');
const PLACE_OFFSET = 49;
const CPUCT = 1.0;
const MCTS_SIMS = 200;
const HYBRID_TOP_K = 10;
const HYBRID_TIME_MS = 7000;

const args = process.argv.slice(2);
const gamesIdx = args.indexOf('--games');
const NUM_GAMES = gamesIdx >= 0 && args[gamesIdx + 1] ? parseInt(args[gamesIdx + 1]) : 20;

// ── Shared ONNX ──

let session: ortNode.InferenceSession | null = null;

async function getSession() {
  if (!session) session = await ortNode.InferenceSession.create(MODEL_PATH);
  return session;
}

async function getPolicy(board: Cell[][], player: PlayerColor, opponent: PlayerColor): Promise<{ policy: Float32Array; value: number }> {
  const sess = await getSession();
  const t = boardToTensor(board, player, opponent, PLAYERS);
  const t10 = new Float32Array(10 * 7 * 7);
  t10.set(t);
  const input = new ortNode.Tensor('float32', t10, [1, 10, 7, 7]);
  const r = await sess.run({ board: input });

  const lp = r['policy'].data as Float32Array;
  const policy = new Float32Array(ACTION_SIZE);
  let mx = -Infinity;
  for (let i = 0; i < ACTION_SIZE; i++) { const v = lp[PLACE_OFFSET + i]; if (v > mx) mx = v; }
  let sum = 0;
  for (let i = 0; i < ACTION_SIZE; i++) { policy[i] = Math.exp(lp[PLACE_OFFSET + i] - mx); sum += policy[i]; }
  for (let i = 0; i < ACTION_SIZE; i++) policy[i] /= sum;

  const value = (r['value'].data as Float32Array)[0];
  return { policy, value };
}

// ── Hybrid: neural policy → deep alpha-beta ──

async function hybridMove(board: Cell[][], player: PlayerColor, opponent: PlayerColor): Promise<PlayerAction | null> {
  const { policy } = await getPolicy(board, player, opponent);
  const validMask = getValidActionMask(board, player, getLegalMoves, getLegalWallActions, cloneBoard);

  // Mask and get top-K
  const masked = new Float32Array(ACTION_SIZE);
  let sum = 0;
  for (let i = 0; i < ACTION_SIZE; i++) { masked[i] = policy[i] * validMask[i]; sum += masked[i]; }
  if (sum > 0) for (let i = 0; i < ACTION_SIZE; i++) masked[i] /= sum;

  const indexed: { idx: number; prob: number }[] = [];
  for (let i = 0; i < ACTION_SIZE; i++) if (masked[i] > 0) indexed.push({ idx: i, prob: masked[i] });
  indexed.sort((a, b) => b.prob - a.prob);

  const stones = getPlayerStones(board, player);
  const candidates: PlayerAction[] = [];

  for (let k = 0; k < Math.min(HYBRID_TOP_K, indexed.length); k++) {
    const decoded = decodeNeuralAction(indexed[k].idx, stones);
    if (!decoded) continue;

    const testBoard = cloneBoard(board);
    if (decoded.from.x !== decoded.to.x || decoded.from.y !== decoded.to.y) {
      testBoard[decoded.from.y][decoded.from.x].stone = null;
      testBoard[decoded.to.y][decoded.to.x].stone = player;
    }
    const walls = getLegalWallActions(testBoard, decoded.to);
    if (walls.find(w => w.pos.x === decoded.to.x && w.pos.y === decoded.to.y && w.side === decoded.wallSide)) {
      candidates.push({ from: decoded.from, to: decoded.to, wall: { pos: decoded.to, side: decoded.wallSide } });
    }
  }

  if (candidates.length === 0) return null;

  const config = { ...DIFFICULTY_CONFIGS.advanced, timeLimitMs: HYBRID_TIME_MS, pruneWidth: 0 };
  return findBestActionFromCandidates(board, player, PLAYERS, config, candidates) ?? candidates[0];
}

// ── Pure MCTS ──

interface MCTSNode { n: number; w: number; q: number; p: number }

async function mctsMove(board: Cell[][], player: PlayerColor, opponent: PlayerColor): Promise<PlayerAction | null> {
  const tree = new Map<string, Map<number, MCTSNode>>();
  const validCache = new Map<string, Float32Array>();

  function bk(b: Cell[][], p: PlayerColor): string {
    let k = p as string;
    for (let y = 0; y < b.length; y++)
      for (let x = 0; x < b.length; x++) {
        const c = b[y][x]; k += (c.stone || '.') + (c.wallTop || '.') + (c.wallLeft || '.');
      }
    return k;
  }

  function vm(b: Cell[][], p: PlayerColor): Float32Array {
    const k = bk(b, p);
    let m = validCache.get(k);
    if (!m) { m = getValidActionMask(b, p, getLegalMoves, getLegalWallActions, cloneBoard); validCache.set(k, m); }
    return m;
  }

  async function sim(b: Cell[][], cp: PlayerColor, co: PlayerColor, depth: number): Promise<number> {
    if (depth > 50) return 0;
    const m1 = vm(b, cp);
    let h1 = false;
    for (let i = 0; i < ACTION_SIZE; i++) { if (m1[i] > 0) { h1 = true; break; } }
    if (!h1) {
      const m2 = vm(b, co);
      let h2 = false;
      for (let i = 0; i < ACTION_SIZE; i++) { if (m2[i] > 0) { h2 = true; break; } }
      if (h2) return await sim(b, co, cp, depth + 1);
      const t = getTerritoryMap(b, PLAYERS);
      const own = t[player]?.size ?? 0; const opp = t[opponent]?.size ?? 0;
      return own > opp ? 1 : opp > own ? -1 : 0;
    }

    const sk = bk(b, cp);
    let nm = tree.get(sk);
    if (!nm) {
      const { policy, value } = await getPolicy(b, cp, co);
      let s = 0;
      for (let i = 0; i < ACTION_SIZE; i++) { policy[i] *= m1[i]; s += policy[i]; }
      if (s > 0) for (let i = 0; i < ACTION_SIZE; i++) policy[i] /= s;
      nm = new Map();
      for (let i = 0; i < ACTION_SIZE; i++) if (m1[i] > 0) nm.set(i, { n: 0, w: 0, q: 0, p: policy[i] });
      tree.set(sk, nm);
      return cp === player ? value : -value;
    }

    let ba = -1, bu = -Infinity, tn = 0;
    for (const [, nd] of nm) tn += nd.n;
    const sq = Math.sqrt(tn + 1);
    for (const [a, nd] of nm) { const u = nd.q + CPUCT * nd.p * sq / (1 + nd.n); if (u > bu) { bu = u; ba = a; } }
    if (ba === -1) return 0;

    const stones = getPlayerStones(b, cp);
    const d = decodeNeuralAction(ba, stones);
    if (!d) return 0;
    const nb = cloneBoard(b);
    if (d.from.x !== d.to.x || d.from.y !== d.to.y) { nb[d.from.y][d.from.x].stone = null; nb[d.to.y][d.to.x].stone = cp; }
    placeWall(nb, { pos: d.to, side: d.wallSide }, cp);

    const v = await sim(nb, co, cp, depth + 1);
    const nd = nm.get(ba)!;
    const nv = cp === player ? v : -v;
    nd.n++; nd.w += nv; nd.q = nd.w / nd.n;
    return v;
  }

  for (let i = 0; i < MCTS_SIMS; i++) await sim(board, player, opponent, 0);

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

async function playGame(hybridColor: PlayerColor): Promise<{
  winner: PlayerColor | 'draw';
  scores: Record<string, number>;
  turns: number;
}> {
  const mctsColor = hybridColor === 'R' ? 'B' : 'R';
  const board = createEmptyBoard(BOARD_SIZE);

  const fixed = getInitialPlacements(BOARD_SIZE, PLAYERS);
  for (const [color, positions] of Object.entries(fixed))
    for (const pos of positions as Pos[])
      board[pos.y][pos.x].stone = color as PlayerColor;

  for (const p of placingOrder(PLAYERS, BOARD_SIZE)) {
    const pos = computeAIPlacement(board, p, PLAYERS);
    if (pos) board[pos.y][pos.x].stone = p;
  }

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

    const opponent = cur === 'R' ? 'B' : 'R';
    let action: PlayerAction | null;
    if (cur === hybridColor) {
      action = await hybridMove(board, cur, opponent);
    } else {
      action = await mctsMove(board, cur, opponent);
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
  console.log(`\nHybrid vs MCTS (${MCTS_SIMS} sims) — ${NUM_GAMES} games`);
  console.log(`Hybrid: neural top-${HYBRID_TOP_K} → ${HYBRID_TIME_MS}ms alpha-beta`);
  console.log(`Hybrid alternates colors each game.\n`);

  let hWins = 0, mWins = 0, draws = 0;

  for (let i = 0; i < NUM_GAMES; i++) {
    const hc: PlayerColor = i % 2 === 0 ? 'R' : 'B';
    const mc = hc === 'R' ? 'B' : 'R';

    process.stdout.write(`  Game ${i + 1}/${NUM_GAMES} [Hybrid=${hc} MCTS=${mc}] `);
    const t0 = Date.now();
    const r = await playGame(hc);
    const s = ((Date.now() - t0) / 1000).toFixed(1);

    const rs = r.scores['R'] ?? 0;
    const bs = r.scores['B'] ?? 0;

    if (r.winner === 'draw') { draws++; console.log(`→ Draw ${rs}-${bs} (${r.turns}t, ${s}s)`); }
    else if (r.winner === hc) { hWins++; console.log(`→ Hybrid wins ${rs}-${bs} (${r.turns}t, ${s}s)`); }
    else { mWins++; console.log(`→ MCTS wins ${rs}-${bs} (${r.turns}t, ${s}s)`); }
  }

  console.log(`\n── Results ──`);
  console.log(`  Hybrid: ${hWins} wins`);
  console.log(`  MCTS:   ${mWins} wins`);
  console.log(`  Draws:  ${draws}`);
  console.log(`  Hybrid win rate: ${((hWins / NUM_GAMES) * 100).toFixed(0)}%\n`);
}

main().catch(console.error);
