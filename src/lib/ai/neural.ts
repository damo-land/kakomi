/**
 * Neural network inference for the expert AI.
 * Loads the ONNX model and provides board encoding + policy decoding.
 *
 * Action space: 784 = 4 stones × 49 destinations × 4 wall sides
 * Input tensor: 10 feature planes × 7×7
 */

import { Cell, PlayerColor, PlayerAction, Pos, WallSide } from '@/lib/types';
import { getPlayerStones } from '@/utils/board';
import { getTerritoryMap } from '@/utils/territory';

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

/**
 * Encode the board state into a 9-plane tensor from the given player's perspective.
 * Must match board_to_tensor in WallGoGame.py exactly.
 */
export function boardToTensor(
  board: Cell[][],
  player: PlayerColor,
  opponent: PlayerColor,
  players: PlayerColor[],
): Float32Array {
  const tensor = new Float32Array(10 * N * N);
  const size = board.length;

  // Helper to set a plane value
  const set = (plane: number, y: number, x: number, val: number) => {
    tensor[plane * N * N + y * N + x] = val;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cell = board[y][x];

      // Plane 0: current player stones
      if (cell.stone === player) set(0, y, x, 1);
      // Plane 1: opponent stones
      if (cell.stone === opponent) set(1, y, x, 1);

      // Plane 2: current player wallTop
      if (cell.wallTop === player) set(2, y, x, 1);
      // Plane 3: opponent wallTop
      if (cell.wallTop === opponent) set(3, y, x, 1);

      // Plane 4: current player wallLeft
      if (cell.wallLeft === player) set(4, y, x, 1);
      // Plane 5: opponent wallLeft
      if (cell.wallLeft === opponent) set(5, y, x, 1);

      // Plane 6: board edges
      if (x === 0 || x === size - 1 || y === 0 || y === size - 1) {
        set(6, y, x, 1);
      }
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

  return tensor;
}

/** ONNX inference session — loaded lazily on first use. */
let sessionPromise: Promise<import('onnxruntime-web').InferenceSession> | null = null;

async function getSession(): Promise<import('onnxruntime-web').InferenceSession> {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const ort = await import('onnxruntime-web');
      // Disable WASM threading to avoid worker issues in Next.js
      ort.env.wasm.numThreads = 1;
      return ort.InferenceSession.create('/wallgo_7x7.onnx');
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
  const inputTensor = new ort.Tensor('float32', tensor, [1, 10, N, N]);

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
