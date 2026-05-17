/**
 * Pit two MCTS sim counts against each other (same model).
 * Run: npx tsx scripts/pit-sims.ts [--games N] [--sims-a N] [--sims-b N]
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
const MODEL_PATH = path.resolve('public/wallgo_7x7.onnx');
const PLACE_OFFSET = 49;
const CPUCT = 1.0;

const args = process.argv.slice(2);
function getArg(name: string, fallback: string): string {
  const idx = args.indexOf(name);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
}

const NUM_GAMES = parseInt(getArg('--games', '50'));
const SIMS_A = parseInt(getArg('--sims-a', '400'));
const SIMS_B = parseInt(getArg('--sims-b', '200'));

let session: ortNode.InferenceSession;
async function predict(board: Cell[][], player: PlayerColor, opponent: PlayerColor) {
  if (!session) session = await ortNode.InferenceSession.create(MODEL_PATH);
  const t = boardToTensor(board, player, opponent, PLAYERS);
  const t10 = new Float32Array(10 * 7 * 7);
  t10.set(t);
  const input = new ortNode.Tensor('float32', t10, [1, 10, 7, 7]);
  const r = await session.run({ board: input });
  const lp = r['policy'].data as Float32Array;
  const policy = new Float32Array(ACTION_SIZE);
  let mx = -Infinity;
  for (let i = 0; i < ACTION_SIZE; i++) { const v = lp[PLACE_OFFSET + i]; if (v > mx) mx = v; }
  let sum = 0;
  for (let i = 0; i < ACTION_SIZE; i++) { policy[i] = Math.exp(lp[PLACE_OFFSET + i] - mx); sum += policy[i]; }
  for (let i = 0; i < ACTION_SIZE; i++) policy[i] /= sum;
  return { policy, value: (r['value'].data as Float32Array)[0] };
}

interface MCTSNode { n: number; w: number; q: number; p: number }

async function mctsMove(board: Cell[][], player: PlayerColor, opponent: PlayerColor, numSims: number): Promise<PlayerAction | null> {
  const tree = new Map<string, Map<number, MCTSNode>>();
  const vc = new Map<string, Float32Array>();
  function bk(b: Cell[][], p: PlayerColor) { let k = p as string; for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) { const c = b[y][x]; k += (c.stone||'.')+(c.wallTop||'.')+(c.wallLeft||'.'); } return k; }
  function vm(b: Cell[][], p: PlayerColor) { const k = bk(b, p); let m = vc.get(k); if (!m) { m = getValidActionMask(b, p, getLegalMoves, getLegalWallActions, cloneBoard); vc.set(k, m); } return m; }

  async function sim(b: Cell[][], cp: PlayerColor, co: PlayerColor, d: number): Promise<number> {
    if (d > 50) return 0;
    const m1 = vm(b, cp); let h1 = false;
    for (let i = 0; i < ACTION_SIZE; i++) { if (m1[i] > 0) { h1 = true; break; } }
    if (!h1) { const m2 = vm(b, co); let h2 = false; for (let i = 0; i < ACTION_SIZE; i++) { if (m2[i] > 0) { h2 = true; break; } } if (h2) return await sim(b, co, cp, d + 1); const t = getTerritoryMap(b, PLAYERS); const own = t[player]?.size ?? 0; const opp = t[opponent]?.size ?? 0; return own > opp ? 1 : opp > own ? -1 : 0; }
    const sk = bk(b, cp); let nm = tree.get(sk);
    if (!nm) { const { policy, value } = await predict(b, cp, co); let s = 0; for (let i = 0; i < ACTION_SIZE; i++) { policy[i] *= m1[i]; s += policy[i]; } if (s > 0) for (let i = 0; i < ACTION_SIZE; i++) policy[i] /= s; nm = new Map(); for (let i = 0; i < ACTION_SIZE; i++) if (m1[i] > 0) nm.set(i, { n: 0, w: 0, q: 0, p: policy[i] }); tree.set(sk, nm); return cp === player ? value : -value; }
    let ba = -1, bu = -Infinity, tn = 0; for (const [, nd] of nm) tn += nd.n; const sq = Math.sqrt(tn + 1); for (const [a, nd] of nm) { const u = nd.q + CPUCT * nd.p * sq / (1 + nd.n); if (u > bu) { bu = u; ba = a; } } if (ba === -1) return 0;
    const stones = getPlayerStones(b, cp); const dec = decodeNeuralAction(ba, stones); if (!dec) return 0; const nb = cloneBoard(b); if (dec.from.x !== dec.to.x || dec.from.y !== dec.to.y) { nb[dec.from.y][dec.from.x].stone = null; nb[dec.to.y][dec.to.x].stone = cp; } placeWall(nb, { pos: dec.to, side: dec.wallSide }, cp);
    const v = await sim(nb, co, cp, d + 1); const nd = nm.get(ba)!; const nv = cp === player ? v : -v; nd.n++; nd.w += nv; nd.q = nd.w / nd.n; return v;
  }

  for (let i = 0; i < numSims; i++) await sim(board, player, opponent, 0);
  const rk = bk(board, player); const rn = tree.get(rk); if (!rn) return null;
  let ba = -1, bv = 0; for (const [a, nd] of rn) if (nd.n > bv) { bv = nd.n; ba = a; }
  const stones = getPlayerStones(board, player); const dec = decodeNeuralAction(ba, stones); if (!dec) return null;
  return { from: dec.from, to: dec.to, wall: { pos: dec.to, side: dec.wallSide } };
}

async function playGame(aColor: PlayerColor): Promise<{ winner: PlayerColor | 'draw'; scores: Record<string, number>; turns: number }> {
  const board = createEmptyBoard(BOARD_SIZE);
  const fixed = getInitialPlacements(BOARD_SIZE, PLAYERS);
  for (const [color, positions] of Object.entries(fixed)) for (const pos of positions as Pos[]) board[pos.y][pos.x].stone = color as PlayerColor;
  for (const p of placingOrder(PLAYERS, BOARD_SIZE)) { const pos = computeAIPlacement(board, p, PLAYERS); if (pos) board[pos.y][pos.x].stone = p; }
  const draftOrder = placingOrder(PLAYERS, BOARD_SIZE);
  let cur: PlayerColor = draftOrder[draftOrder.length - 1] === 'R' ? 'B' : 'R';
  let turns = 0;
  while (turns < 200) {
    if (checkGameEnd(board, PLAYERS)) break;
    if (!playerHasActions(board, cur)) { const other = cur === 'R' ? 'B' : 'R'; if (!playerHasActions(board, other)) break; cur = other; continue; }
    const opp = cur === 'R' ? 'B' : 'R';
    const sims = cur === aColor ? SIMS_A : SIMS_B;
    const action = await mctsMove(board, cur, opp, sims);
    if (!action) break;
    if (action.from.x !== action.to.x || action.from.y !== action.to.y) { board[action.from.y][action.from.x].stone = null; board[action.to.y][action.to.x].stone = cur; }
    placeWall(board, action.wall, cur); turns++; cur = cur === 'R' ? 'B' : 'R';
  }
  const winner = determineWinner(board, PLAYERS);
  const territories = getTerritoryMap(board, PLAYERS);
  const scores = calculateScores(territories, PLAYERS, {});
  return { winner, scores, turns };
}

async function main() {
  console.log(`\n${SIMS_A}-sim vs ${SIMS_B}-sim MCTS — ${NUM_GAMES} games`);
  console.log(`${SIMS_A}-sim alternates colors each game.\n`);
  let aW = 0, bW = 0, dr = 0;
  for (let i = 0; i < NUM_GAMES; i++) {
    const ac: PlayerColor = i % 2 === 0 ? 'R' : 'B';
    const bc = ac === 'R' ? 'B' : 'R';
    process.stdout.write(`  Game ${i + 1}/${NUM_GAMES} [${SIMS_A}=${ac} ${SIMS_B}=${bc}] `);
    const t0 = Date.now();
    const r = await playGame(ac);
    const s = ((Date.now() - t0) / 1000).toFixed(1);
    const rs = r.scores['R'] ?? 0; const bs = r.scores['B'] ?? 0;
    if (r.winner === 'draw') { dr++; console.log(`→ Draw ${rs}-${bs} (${r.turns}t, ${s}s)`); }
    else if (r.winner === ac) { aW++; console.log(`→ ${SIMS_A}-sim wins ${rs}-${bs} (${r.turns}t, ${s}s)`); }
    else { bW++; console.log(`→ ${SIMS_B}-sim wins ${rs}-${bs} (${r.turns}t, ${s}s)`); }
  }
  console.log(`\n── Results ──`);
  console.log(`  ${SIMS_A}-sim: ${aW} wins`);
  console.log(`  ${SIMS_B}-sim: ${bW} wins`);
  console.log(`  Draws: ${dr}`);
  console.log(`  ${SIMS_A}-sim win rate: ${((aW / NUM_GAMES) * 100).toFixed(0)}%\n`);
}
main().catch(console.error);
