/**
 * Pit two ONNX models against each other with MCTS.
 * Run: npx tsx scripts/pit-onnx.ts [--games N] [--sims N] [--model-a PATH] [--model-b PATH]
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

const BOARD_SIZE = 7;
const PLAYERS: PlayerColor[] = ['R', 'B'];
const PLACE_OFFSET = 49;

const args = process.argv.slice(2);
function getArg(name: string, fallback: string): string {
  const idx = args.indexOf(name);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
}

const NUM_GAMES = parseInt(getArg('--games', '20'));
const MODEL_A_PATH = path.resolve(getArg('--model-a', 'public/wallgo_7x7_2.onnx'));
const MODEL_B_PATH = path.resolve(getArg('--model-b', 'public/wallgo_7x7.onnx'));
const MODEL_A_NAME = path.basename(MODEL_A_PATH);
const MODEL_B_NAME = path.basename(MODEL_B_PATH);

// Per-player MCTS settings (defaults match original: 200 sims, cpuct 1.0, depth 50)
interface MCTSConfig { sims: number; cpuct: number; maxDepth: number }
const CONFIG_A: MCTSConfig = {
  sims: parseInt(getArg('--sims-a', getArg('--sims', '200'))),
  cpuct: parseFloat(getArg('--cpuct-a', getArg('--cpuct', '1.0'))),
  maxDepth: parseInt(getArg('--depth-a', getArg('--depth', '50'))),
};
const CONFIG_B: MCTSConfig = {
  sims: parseInt(getArg('--sims-b', getArg('--sims', '200'))),
  cpuct: parseFloat(getArg('--cpuct-b', getArg('--cpuct', '1.0'))),
  maxDepth: parseInt(getArg('--depth-b', getArg('--depth', '50'))),
};

// ── ONNX inference ──

const sessions: Record<string, ortNode.InferenceSession> = {};

async function getSession(modelPath: string) {
  if (!sessions[modelPath]) {
    sessions[modelPath] = await ortNode.InferenceSession.create(modelPath);
  }
  return sessions[modelPath];
}

async function predict(
  modelPath: string,
  board: Cell[][],
  player: PlayerColor,
  opponent: PlayerColor,
) {
  const sess = await getSession(modelPath);
  const tensor = boardToTensor(board, player, opponent, PLAYERS);
  const inputTensor = new ortNode.Tensor('float32', tensor, [1, 17, 7, 7]);
  const results = await sess.run({ board: inputTensor });

  const logPolicy = results['policy'].data as Float32Array;
  const policy = new Float32Array(ACTION_SIZE);
  let maxLog = -Infinity;
  for (let i = 0; i < ACTION_SIZE; i++) {
    const v = logPolicy[PLACE_OFFSET + i];
    if (v > maxLog) maxLog = v;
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

// ── MCTS ──

interface MCTSNode { n: number; w: number; q: number; p: number }

async function mctsMove(
  modelPath: string,
  board: Cell[][],
  player: PlayerColor,
  opponent: PlayerColor,
  config: MCTSConfig = CONFIG_A,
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

  function vm(b: Cell[][], p: PlayerColor): Float32Array {
    const k = bk(b, p);
    let m = validCache.get(k);
    if (!m) {
      m = getValidActionMask(b, p, getLegalMoves, getLegalWallActions, cloneBoard);
      validCache.set(k, m);
    }
    return m;
  }

  async function sim(b: Cell[][], cp: PlayerColor, co: PlayerColor, depth: number): Promise<number> {
    if (depth > config.maxDepth) return 0;

    const m1 = vm(b, cp);
    const m2 = vm(b, co);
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
      const { policy, value } = await predict(modelPath, b, cp, co);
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
      const u = nd.q + config.cpuct * nd.p * sq / (1 + nd.n);
      if (u > bu) { bu = u; ba = a; }
    }
    if (ba === -1) return 0;

    const stones = getPlayerStones(b, cp);
    const d = decodeNeuralAction(ba, stones);
    if (!d) return 0;
    const nb = cloneBoard(b);
    if (d.from.x !== d.to.x || d.from.y !== d.to.y) {
      nb[d.from.y][d.from.x].stone = null;
      nb[d.to.y][d.to.x].stone = cp;
    }
    placeWall(nb, { pos: d.to, side: d.wallSide }, cp);

    const v = await sim(nb, co, cp, depth + 1);
    const nd = nm.get(ba)!;
    const nv = cp === player ? v : -v;
    nd.n++; nd.w += nv; nd.q = nd.w / nd.n;
    return v;
  }

  for (let i = 0; i < config.sims; i++) await sim(board, player, opponent, 0);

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

async function playGame(aColor: PlayerColor): Promise<{
  winner: PlayerColor | 'draw';
  scores: Record<string, number>;
  turns: number;
}> {
  const bColor = aColor === 'R' ? 'B' : 'R';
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

    const isA = cur === aColor;
    const modelPath = isA ? MODEL_A_PATH : MODEL_B_PATH;
    const config = isA ? CONFIG_A : CONFIG_B;
    const opponent = cur === 'R' ? 'B' : 'R';
    const action = await mctsMove(modelPath, board, cur, opponent, config);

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
  console.log(`\n${MODEL_A_NAME} vs ${MODEL_B_NAME} — ${NUM_GAMES} games`);
  console.log(`  A: ${CONFIG_A.sims} sims, cpuct=${CONFIG_A.cpuct}, depth=${CONFIG_A.maxDepth}`);
  console.log(`  B: ${CONFIG_B.sims} sims, cpuct=${CONFIG_B.cpuct}, depth=${CONFIG_B.maxDepth}`);
  console.log(`Model A alternates colors each game.\n`);

  let aWins = 0, bWins = 0, draws = 0;

  for (let i = 0; i < NUM_GAMES; i++) {
    const ac: PlayerColor = i % 2 === 0 ? 'R' : 'B';
    const bc = ac === 'R' ? 'B' : 'R';

    process.stdout.write(`  Game ${i + 1}/${NUM_GAMES} [${MODEL_A_NAME}=${ac} ${MODEL_B_NAME}=${bc}] `);
    const t0 = Date.now();
    const r = await playGame(ac);
    const s = ((Date.now() - t0) / 1000).toFixed(1);

    const rs = r.scores['R'] ?? 0;
    const bs = r.scores['B'] ?? 0;

    if (r.winner === 'draw') { draws++; console.log(`→ Draw ${rs}-${bs} (${r.turns}t, ${s}s)`); }
    else if (r.winner === ac) { aWins++; console.log(`→ ${MODEL_A_NAME} wins ${rs}-${bs} (${r.turns}t, ${s}s)`); }
    else { bWins++; console.log(`→ ${MODEL_B_NAME} wins ${rs}-${bs} (${r.turns}t, ${s}s)`); }
  }

  console.log(`\n── Results ──`);
  console.log(`  ${MODEL_A_NAME}: ${aWins} wins`);
  console.log(`  ${MODEL_B_NAME}: ${bWins} wins`);
  console.log(`  Draws: ${draws}`);
  console.log(`  ${MODEL_A_NAME} win rate: ${((aWins / NUM_GAMES) * 100).toFixed(0)}%\n`);
}

main().catch(console.error);
