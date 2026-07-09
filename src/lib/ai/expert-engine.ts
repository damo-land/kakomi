/**
 * Expert AI engine — neural MCTS with the app's real game rules.
 * Server-side only (onnxruntime-node). Used by /api/ai/move and by
 * scripts/ (eval, verification) so the search is testable outside the route.
 */

import { Cell, Handicaps, PlayerAction, PlayerColor, Pos } from '@/lib/types';
import { cloneBoard, getPlayerStones } from '@/utils/board';
import { getLegalMoves } from '@/utils/move';
import { getLegalWallActions, placeWall } from '@/utils/wall';
import { checkGameEnd, determineWinner } from '@/utils/game';
import {
  boardToTensor,
  getValidActionMask,
  decodeNeuralAction,
  ACTION_SIZE,
} from '@/lib/ai/neural';

const N = 7;
const PLACE_OFFSET = 49;
const DEFAULT_NUM_SIMS = 2400;
const CPUCT = 1.4;

// Lazy-loaded ONNX session
let sessionPromise: Promise<import('onnxruntime-node').InferenceSession> | null = null;

async function getSession() {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const ort = await import('onnxruntime-node');
      const path = await import('path');
      const modelPath = path.join(process.cwd(), 'public', 'wallgo_7x7.onnx');
      return ort.InferenceSession.create(modelPath);
    })();
  }
  return sessionPromise;
}

async function predict(
  board: Cell[][],
  player: PlayerColor,
  opponent: PlayerColor,
  players: PlayerColor[],
) {
  const session = await getSession();
  const ort = await import('onnxruntime-node');

  const tensor = boardToTensor(board, player, opponent, players);
  const inputTensor = new ort.Tensor('float32', tensor, [1, 17, N, N]);
  const results = await session.run({ board: inputTensor });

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

  // Placement head: log-probs over the 49 board cells (first PLACE_OFFSET
  // entries of the policy output). Used during the placing phase.
  const placeLogits = new Float32Array(PLACE_OFFSET);
  for (let i = 0; i < PLACE_OFFSET; i++) placeLogits[i] = logPolicy[i];

  const value = (results['value'].data as Float32Array)[0];
  return { policy, placeLogits, value };
}

// ── MCTS ──

interface MCTSNode { n: number; w: number; q: number; p: number }

function boardKey(b: Cell[][], p: PlayerColor): string {
  let k = p as string;
  for (let y = 0; y < b.length; y++)
    for (let x = 0; x < b.length; x++) {
      const c = b[y][x];
      k += (c.stone || '.') + (c.wallTop || '.') + (c.wallLeft || '.');
    }
  return k;
}

export async function mctsMove(
  board: Cell[][],
  player: PlayerColor,
  opponent: PlayerColor,
  players: PlayerColor[],
  handicaps: Handicaps,
  numSims: number = DEFAULT_NUM_SIMS,
): Promise<{ action: PlayerAction; value: number } | null> {
  const tree = new Map<string, Map<number, MCTSNode>>();
  const validCache = new Map<string, Float32Array>();
  // Terminal cache: board content -> result from root player's perspective
  // (+1 root wins, -1 opponent wins, 0 draw), or null if not terminal.
  const terminalCache = new Map<string, number | null>();

  function getValid(b: Cell[][], p: PlayerColor): Float32Array {
    const k = boardKey(b, p);
    let m = validCache.get(k);
    if (!m) {
      m = getValidActionMask(b, p, getLegalMoves, getLegalWallActions, cloneBoard);
      validCache.set(k, m);
    }
    return m;
  }

  /** True game-end check with the app's real rules. A player with no legal
   * actions has all stones sealed, which already satisfies checkGameEnd —
   * so this single check also covers the blocked-player case. */
  function terminal(b: Cell[][]): number | null {
    const k = boardKey(b, 'T' as PlayerColor);
    const cached = terminalCache.get(k);
    if (cached !== undefined) return cached;

    let result: number | null = null;
    if (checkGameEnd(b, players)) {
      const w = determineWinner(b, players, handicaps);
      result = w === 'draw' ? 0 : w === player ? 1 : -1;
    }
    terminalCache.set(k, result);
    return result;
  }

  function applyAction(b: Cell[][], p: PlayerColor, actionIdx: number): Cell[][] | null {
    const stones = getPlayerStones(b, p);
    const decoded = decodeNeuralAction(actionIdx, stones);
    if (!decoded) return null;
    const nb = cloneBoard(b);
    if (decoded.from.x !== decoded.to.x || decoded.from.y !== decoded.to.y) {
      nb[decoded.from.y][decoded.from.x].stone = null;
      nb[decoded.to.y][decoded.to.x].stone = p;
    }
    placeWall(nb, { pos: decoded.to, side: decoded.wallSide }, p);
    return nb;
  }

  async function simulate(
    b: Cell[][], cp: PlayerColor, co: PlayerColor, depth: number,
  ): Promise<number> {
    const t = terminal(b);
    if (t !== null) return t;

    if (depth > 80) {
      // Depth cap: fall back to the value head instead of a fake draw
      const { value } = await predict(b, cp, co, players);
      return cp === player ? value : -value;
    }

    const mask = getValid(b, cp);
    const sk = boardKey(b, cp);
    let nodeMap = tree.get(sk);

    if (!nodeMap) {
      const { policy, value } = await predict(b, cp, co, players);
      let sum = 0;
      for (let i = 0; i < ACTION_SIZE; i++) { policy[i] *= mask[i]; sum += policy[i]; }
      if (sum > 0) for (let i = 0; i < ACTION_SIZE; i++) policy[i] /= sum;
      nodeMap = new Map();
      for (let i = 0; i < ACTION_SIZE; i++)
        if (mask[i] > 0) nodeMap.set(i, { n: 0, w: 0, q: 0, p: policy[i] });
      tree.set(sk, nodeMap);
      return cp === player ? value : -value;
    }

    let bestAction = -1, bestUcb = -Infinity, totalN = 0;
    for (const [, nd] of nodeMap) totalN += nd.n;
    const sqrtN = Math.sqrt(totalN + 1);
    for (const [a, nd] of nodeMap) {
      const ucb = nd.q + CPUCT * nd.p * sqrtN / (1 + nd.n);
      if (ucb > bestUcb) { bestUcb = ucb; bestAction = a; }
    }
    if (bestAction === -1) return 0;

    const nb = applyAction(b, cp, bestAction);
    if (!nb) return 0;

    const v = await simulate(nb, co, cp, depth + 1);
    const nd = nodeMap.get(bestAction)!;
    const nv = cp === player ? v : -v;
    nd.n++; nd.w += nv; nd.q = nd.w / nd.n;
    return v;
  }

  for (let i = 0; i < numSims; i++) {
    await simulate(board, player, opponent, 0);
  }

  // Pick action with most visits
  const rootKey = boardKey(board, player);
  const rootNodes = tree.get(rootKey);
  if (!rootNodes) return null;

  let bestAction = -1, bestVisits = 0;
  for (const [a, nd] of rootNodes) {
    if (nd.n > bestVisits) { bestVisits = nd.n; bestAction = a; }
  }
  if (bestAction === -1) return null;

  const stones = getPlayerStones(board, player);
  const decoded = decodeNeuralAction(bestAction, stones);
  if (!decoded) return null;

  // Root value of the chosen action, from the AI's perspective —
  // used by the client for resign decisions.
  const value = rootNodes.get(bestAction)!.q;

  return {
    action: {
      from: decoded.from,
      to: decoded.to,
      wall: { pos: decoded.to, side: decoded.wallSide },
    },
    value,
  };
}

/** Placement-phase choice: argmax of the net's placement head over empty cells. */
export async function netPlacement(
  board: Cell[][],
  player: PlayerColor,
  opponent: PlayerColor,
  players: PlayerColor[],
): Promise<{ place: Pos; value: number }> {
  const { placeLogits, value } = await predict(board, player, opponent, players);
  let best: Pos = { x: 0, y: 0 };
  let bestLogit = -Infinity;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (board[y][x].stone !== null) continue;
      const l = placeLogits[y * N + x];
      if (l > bestLogit) { bestLogit = l; best = { x, y }; }
    }
  }
  return { place: best, value };
}
