import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { Cell, PlayerColor, PlayerAction } from '@/lib/types';
import { cloneBoard, getPlayerStones } from '@/utils/board';
import { getLegalMoves } from '@/utils/move';
import { getLegalWallActions, placeWall } from '@/utils/wall';
import { getTerritoryMap } from '@/utils/territory';
import {
  boardToTensor,
  getValidActionMask,
  decodeNeuralAction,
  ACTION_SIZE,
} from '@/lib/ai/neural';

const N = 7;
const PLACE_OFFSET = 49;
const NUM_SIMS = 400;
const CPUCT = 1.0;

// In-memory per-user rate limiter: 10 requests per 60 s (resets on server restart)
const userRequestTimes = new Map<string, number[]>();
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 10;

function isRateLimited(userId: string): boolean {
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;
  const recent = (userRequestTimes.get(userId) ?? []).filter(t => t > cutoff);
  if (recent.length >= RATE_LIMIT) {
    userRequestTimes.set(userId, recent);
    return true;
  }
  recent.push(now);
  userRequestTimes.set(userId, recent);
  return false;
}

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

  const tensor9 = boardToTensor(board, player, opponent, players);
  const tensor = new Float32Array(10 * N * N);
  tensor.set(tensor9);

  const inputTensor = new ort.Tensor('float32', tensor, [1, 10, N, N]);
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

  const value = (results['value'].data as Float32Array)[0];
  return { policy, value };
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

async function mctsMove(
  board: Cell[][],
  player: PlayerColor,
  opponent: PlayerColor,
  players: PlayerColor[],
): Promise<PlayerAction | null> {
  const tree = new Map<string, Map<number, MCTSNode>>();
  const validCache = new Map<string, Float32Array>();

  function getValid(b: Cell[][], p: PlayerColor): Float32Array {
    const k = boardKey(b, p);
    let m = validCache.get(k);
    if (!m) {
      m = getValidActionMask(b, p, getLegalMoves, getLegalWallActions, cloneBoard);
      validCache.set(k, m);
    }
    return m;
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
    if (depth > 50) return 0;

    const mask = getValid(b, cp);
    let hasMove = false;
    for (let i = 0; i < ACTION_SIZE; i++) { if (mask[i] > 0) { hasMove = true; break; } }

    if (!hasMove) {
      const mask2 = getValid(b, co);
      let opp = false;
      for (let i = 0; i < ACTION_SIZE; i++) { if (mask2[i] > 0) { opp = true; break; } }
      if (opp) return await simulate(b, co, cp, depth + 1);
      const t = getTerritoryMap(b, players);
      const own = t[player]?.size ?? 0;
      const oppS = t[opponent]?.size ?? 0;
      return own > oppS ? 1 : oppS > own ? -1 : 0;
    }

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

  for (let i = 0; i < NUM_SIMS; i++) {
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

  return {
    from: decoded.from,
    to: decoded.to,
    wall: { pos: decoded.to, side: decoded.wallSide },
  };
}

// ── API Handler ──

interface MoveRequest {
  board: Cell[][];
  player: PlayerColor;
  players: PlayerColor[];
}

const VALID_COLORS = new Set(['R', 'B', 'G', 'Y']);

function isValidBoard(board: unknown): board is Cell[][] {
  if (!Array.isArray(board) || board.length !== 7) return false;
  for (const row of board) {
    if (!Array.isArray(row) || row.length !== 7) return false;
    for (const cell of row) {
      if (typeof cell !== 'object' || cell === null) return false;
      const c = cell as Record<string, unknown>;
      if (c.stone !== null && !VALID_COLORS.has(c.stone as string)) return false;
      if (c.wallTop !== null && !VALID_COLORS.has(c.wallTop as string)) return false;
      if (c.wallLeft !== null && !VALID_COLORS.has(c.wallLeft as string)) return false;
    }
  }
  return true;
}

export async function POST(req: NextRequest) {
  // Require authentication to prevent unauthenticated resource exhaustion
  // (each call runs 400 MCTS simulations). Expert AI falls back gracefully in useAI.ts.
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (isRateLimited(user.id)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  try {
    const body: MoveRequest = await req.json();
    const { board, player, players } = body;

    if (!isValidBoard(board)) {
      return NextResponse.json({ error: 'Invalid board' }, { status: 400 });
    }
    if (!player || !VALID_COLORS.has(player)) {
      return NextResponse.json({ error: 'Invalid player' }, { status: 400 });
    }
    if (!Array.isArray(players) || players.length !== 2 || !players.every(p => VALID_COLORS.has(p))) {
      return NextResponse.json({ error: 'Invalid players' }, { status: 400 });
    }

    const opponent = players.find(p => p !== player)!;
    const action = await mctsMove(board, player, opponent, players);

    if (!action) {
      return NextResponse.json({ error: 'No valid move found' }, { status: 422 });
    }

    return NextResponse.json({ action });
  } catch (err) {
    console.error('AI move error:', err);
    return NextResponse.json({ error: 'AI inference failed' }, { status: 500 });
  }
}
