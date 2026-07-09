/**
 * Neural network inference for the expert AI.
 * Loads the ONNX model and provides board encoding + policy decoding.
 *
 * Action space: 784 = 4 stones × 49 destinations × 4 wall sides
 * Input tensor: 17 feature planes × 7×7
 */

import { Cell, PlayerColor, PlayerAction, Pos, WallSide } from '@/lib/types';
import { getPlayerStones } from '@/utils/board';
import { getTerritoryMap, floodRegions } from '@/utils/territory';
import { isWallBetween } from '@/utils/wall';
import { getLegalMoves } from '@/utils/move';

const N = 7;
const NUM_STONES = 4;
const PLACE_ACTION_COUNT = N * N; // 49
const MOVE_ACTION_COUNT = NUM_STONES * N * N * 4; // 784
const TOTAL_ACTION_SIZE = PLACE_ACTION_COUNT + MOVE_ACTION_COUNT; // 833
const ACTION_SIZE = MOVE_ACTION_COUNT; // 784 — move actions only (used by callers)

// Wall side mapping: Python uses 0=top, 1=bottom, 2=left, 3=right
const WALL_SIDE_TO_INDEX: Record<WallSide, number> = {
  top: 0, bottom: 1, left: 2, right: 3,
};
const INDEX_TO_WALL_SIDE: WallSide[] = ['top', 'bottom', 'left', 'right'];

function encodeAction(stoneIdx: number, destY: number, destX: number, wallSide: number): number {
  return stoneIdx * (N * N * 4) + destY * (N * 4) + destX * 4 + wallSide;
}

function decodeAction(action: number): [number, number, number, number] {
  const wallSide = action % 4;
  action = Math.floor(action / 4);
  const destX = action % N;
  action = Math.floor(action / N);
  const destY = action % N;
  action = Math.floor(action / N);
  const stoneIdx = action;
  return [stoneIdx, destY, destX, wallSide];
}

const NUM_PLANES = 17;

/**
 * Encode the board state into a 17-plane tensor from the given player's perspective.
 * Must match board_to_tensor in WallGoGame.py exactly.
 *
 * Planes 0-9:  stones, walls, edges, territory, placement indicator
 * Planes 10-11: BFS reachability from each player's stones
 * Planes 12-13: sealed territory (single-owner enclosed regions)
 * Planes 14-15: stone mobility (legal move count, normalized)
 * Plane 16:     game progress (wall count / max walls)
 */
export function boardToTensor(
  board: Cell[][],
  player: PlayerColor,
  opponent: PlayerColor,
  players: PlayerColor[],
): Float32Array {
  const tensor = new Float32Array(NUM_PLANES * N * N);
  const size = board.length;

  const set = (plane: number, y: number, x: number, val: number) => {
    tensor[plane * N * N + y * N + x] = val;
  };

  let totalWalls = 0;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cell = board[y][x];

      if (cell.stone === player) set(0, y, x, 1);
      if (cell.stone === opponent) set(1, y, x, 1);
      if (cell.wallTop === player) set(2, y, x, 1);
      if (cell.wallTop === opponent) set(3, y, x, 1);
      if (cell.wallLeft === player) set(4, y, x, 1);
      if (cell.wallLeft === opponent) set(5, y, x, 1);

      if (x === 0 || x === size - 1 || y === 0 || y === size - 1) {
        set(6, y, x, 1);
      }

      if (cell.wallTop) totalWalls++;
      if (cell.wallLeft) totalWalls++;
    }
  }

  // Planes 7-8: territory
  const territories = getTerritoryMap(board, players);
  const ownTerritory = territories[player];
  const oppTerritory = territories[opponent];

  if (ownTerritory) {
    for (const key of ownTerritory) {
      const [xStr, yStr] = key.split(',');
      set(7, parseInt(yStr), parseInt(xStr), 1);
    }
  }
  if (oppTerritory) {
    for (const key of oppTerritory) {
      const [xStr, yStr] = key.split(',');
      set(8, parseInt(yStr), parseInt(xStr), 1);
    }
  }

  // Plane 9: placement-phase indicator (always 0 during move phase — AI only plays moves)

  // Planes 10-11: BFS reachability
  const ownReach = bfsReachability(board, player);
  const oppReach = bfsReachability(board, opponent);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      set(10, y, x, 1.0 - ownReach[y][x]);
      set(11, y, x, 1.0 - oppReach[y][x]);
    }
  }

  // Planes 12-13: sealed territory
  const regions = floodRegions(board);
  for (const region of regions) {
    if (region.borderColors.size === 1) {
      const owner = [...region.borderColors][0];
      const plane = owner === player ? 12 : owner === opponent ? 13 : -1;
      if (plane >= 0) {
        for (const key of region.cells) {
          const [xStr, yStr] = key.split(',');
          set(plane, parseInt(yStr), parseInt(xStr), 1);
        }
      }
    }
  }

  // Planes 14-15: stone mobility
  const maxMoves = (2 * 2 + 1) ** 2; // (2 * MAX_STEPS + 1)^2 = 25
  for (const p of [player, opponent]) {
    const plane = p === player ? 14 : 15;
    const stones = getPlayerStones(board, p);
    for (const stone of stones) {
      const moves = getLegalMoves(board, stone);
      set(plane, stone.y, stone.x, moves.length / maxMoves);
    }
  }

  // Plane 16: game progress
  const maxWalls = 2 * size * (size - 1); // 84 for 7x7
  const progress = Math.min(totalWalls / maxWalls, 1.0);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      set(16, y, x, progress);
    }
  }

  return tensor;
}

/** BFS distance from player's stones, normalized 0-1. Unreachable = 1.0. */
function bfsReachability(board: Cell[][], player: PlayerColor): number[][] {
  const size = board.length;
  const dist: number[][] = Array.from({ length: size }, () => Array(size).fill(Infinity));
  const queue: [number, number, number][] = [];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (board[y][x].stone === player) {
        dist[y][x] = 0;
        queue.push([x, y, 0]);
      }
    }
  }

  let head = 0;
  while (head < queue.length) {
    const [cx, cy, d] = queue[head++];
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue;
      if (isWallBetween(board, { x: cx, y: cy }, { x: nx, y: ny })) continue;
      if (dist[ny][nx] <= d + 1) continue;
      dist[ny][nx] = d + 1;
      queue.push([nx, ny, d + 1]);
    }
  }

  // Normalize
  let maxDist = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (dist[y][x] < Infinity && dist[y][x] > maxDist) maxDist = dist[y][x];
    }
  }
  if (maxDist === 0) maxDist = 1;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      dist[y][x] = Math.min(dist[y][x] / maxDist, 1.0);
    }
  }
  return dist;
}

/**
 * Model version — bump whenever public/wallgo_7x7.onnx is replaced, so
 * browsers fetch the new weights instead of serving a stale cached model.
 */
export const MODEL_VERSION = '8m-iter500';

/** ONNX inference session — loaded lazily on first use. */
let sessionPromise: Promise<import('onnxruntime-web').InferenceSession> | null = null;

async function getSession(): Promise<import('onnxruntime-web').InferenceSession> {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const ort = await import('onnxruntime-web');
      // Disable WASM threading to avoid worker issues in Next.js
      ort.env.wasm.numThreads = 1;
      return ort.InferenceSession.create(`/wallgo_7x7.onnx?v=${MODEL_VERSION}`);
    })();
  }
  return sessionPromise;
}

export interface NeuralOutput {
  /** Policy: probability for each of 784 actions (after softmax). */
  policy: Float32Array;
  /** Value: [-1, 1] from current player's perspective. */
  value: number;
}

/**
 * Run neural network inference on a board position.
 * Returns policy probabilities and value estimate.
 */
export async function predict(
  board: Cell[][],
  player: PlayerColor,
  opponent: PlayerColor,
  players: PlayerColor[],
): Promise<NeuralOutput> {
  const session = await getSession();
  const ort = await import('onnxruntime-web');

  const tensor = boardToTensor(board, player, opponent, players);
  const inputTensor = new ort.Tensor('float32', tensor, [1, NUM_PLANES, N, N]);

  const results = await session.run({ board: inputTensor });

  // Policy output is log_softmax over 833 actions (49 placement + 784 move).
  // We only need the move actions (offset by PLACE_ACTION_COUNT).
  const logPolicy = results['policy'].data as Float32Array;
  const policy = new Float32Array(ACTION_SIZE);
  let maxLog = -Infinity;
  for (let i = 0; i < ACTION_SIZE; i++) {
    const li = logPolicy[PLACE_ACTION_COUNT + i];
    if (li > maxLog) maxLog = li;
  }
  let sum = 0;
  for (let i = 0; i < ACTION_SIZE; i++) {
    policy[i] = Math.exp(logPolicy[PLACE_ACTION_COUNT + i] - maxLog);
    sum += policy[i];
  }
  for (let i = 0; i < ACTION_SIZE; i++) {
    policy[i] /= sum;
  }

  const value = (results['value'].data as Float32Array)[0];

  return { policy, value };
}

/**
 * Decode a neural network action index into a PlayerAction for the game.
 * Requires knowing the player's stone positions (sorted by y,x — same as getPlayerStones).
 */
export function decodeNeuralAction(
  actionIdx: number,
  stones: Pos[],
): { from: Pos; to: Pos; wallSide: WallSide } | null {
  const [stoneIdx, destY, destX, wallSideIdx] = decodeAction(actionIdx);

  if (stoneIdx >= stones.length) return null;

  const from = stones[stoneIdx];
  const to = { x: destX, y: destY };
  const wallSide = INDEX_TO_WALL_SIDE[wallSideIdx];

  return { from, to, wallSide };
}

/**
 * Build a valid action mask for the current board state.
 * This mirrors WallGoGame.getValidMoves in Python.
 */
export function getValidActionMask(
  board: Cell[][],
  player: PlayerColor,
  getLegalMovesFn: (board: Cell[][], pos: Pos) => Pos[],
  getLegalWallsFn: (board: Cell[][], pos: Pos) => Array<{ pos: Pos; side: WallSide }>,
  cloneBoardFn: (board: Cell[][]) => Cell[][],
): Float32Array {
  const mask = new Float32Array(ACTION_SIZE);
  const stones = getPlayerStones(board, player);

  for (let si = 0; si < stones.length && si < NUM_STONES; si++) {
    const from = stones[si];
    const dests = getLegalMovesFn(board, from);

    for (const dest of dests) {
      if (dest.x === from.x && dest.y === from.y) {
        // Stay in place — check walls at current position
        const walls = getLegalWallsFn(board, dest);
        for (const wall of walls) {
          const wsIdx = WALL_SIDE_TO_INDEX[wall.side];
          mask[encodeAction(si, dest.y, dest.x, wsIdx)] = 1;
        }
      } else {
        // Simulate move, then check legal walls at destination
        const simBoard = cloneBoardFn(board);
        simBoard[from.y][from.x].stone = null;
        simBoard[dest.y][dest.x].stone = player;

        const walls = getLegalWallsFn(simBoard, dest);
        for (const wall of walls) {
          const wsIdx = WALL_SIDE_TO_INDEX[wall.side];
          mask[encodeAction(si, dest.y, dest.x, wsIdx)] = 1;
        }
      }
    }
  }

  return mask;
}

export { ACTION_SIZE, encodeAction, decodeAction };
