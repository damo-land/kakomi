/**
 * Monte Carlo Tree Search using neural network evaluation.
 * Matches the alpha-zero-general MCTS algorithm.
 */

import { Cell, PlayerColor, Pos, WallSide } from '@/lib/types';
import { cloneBoard, getPlayerStones } from '@/utils/board';
import { getLegalMoves } from '@/utils/move';
import { getTerritoryMap } from '@/utils/territory';
import { getLegalWallActions, placeWall } from '@/utils/wall';
import {
  predict,
  getValidActionMask,
  decodeNeuralAction,
  ACTION_SIZE,
} from './neural';

const CPUCT = 1.0; // Exploration constant

interface MCTSNode {
  /** Visit count */
  n: number;
  /** Total value */
  w: number;
  /** Mean value = w/n */
  q: number;
  /** Prior probability from neural network */
  p: number;
}

/**
 * Run MCTS from the given position and return the best action index.
 */
export async function mctsSearch(
  board: Cell[][],
  player: PlayerColor,
  opponent: PlayerColor,
  players: PlayerColor[],
  numSimulations: number = 50,
): Promise<{ actionIdx: number; visits: Int32Array }> {
  // State key → action → node
  const tree = new Map<string, Map<number, MCTSNode>>();
  // Cache for valid action masks
  const validCache = new Map<string, Float32Array>();
  // Cache for terminal state checks
  const terminalCache = new Map<string, number>();

  function boardKey(b: Cell[][], p: PlayerColor): string {
    // Simple serialization — just enough to distinguish states
    let key = p;
    for (let y = 0; y < b.length; y++) {
      for (let x = 0; x < b.length; x++) {
        const c = b[y][x];
        key += (c.stone || '.') + (c.wallTop || '.') + (c.wallLeft || '.');
      }
    }
    return key;
  }

  function getValidMask(b: Cell[][], p: PlayerColor): Float32Array {
    const k = boardKey(b, p);
    let mask = validCache.get(k);
    if (!mask) {
      mask = getValidActionMask(b, p, getLegalMoves, getLegalWallActions, cloneBoard);
      validCache.set(k, mask);
    }
    return mask;
  }

  function applyAction(b: Cell[][], p: PlayerColor, actionIdx: number): Cell[][] {
    const stones = getPlayerStones(b, p);
    const decoded = decodeNeuralAction(actionIdx, stones);
    if (!decoded) return b;

    const newBoard = cloneBoard(b);
    const { from, to, wallSide } = decoded;

    // Move stone
    if (from.x !== to.x || from.y !== to.y) {
      newBoard[from.y][from.x].stone = null;
      newBoard[to.y][to.x].stone = p;
    }

    // Place wall
    placeWall(newBoard, { pos: to, side: wallSide }, p);

    return newBoard;
  }

  function checkTerminal(b: Cell[][], p: PlayerColor): number {
    const k = boardKey(b, p);
    const cached = terminalCache.get(k);
    if (cached !== undefined) return cached;

    // Check if any valid moves remain for either player
    const mask1 = getValidMask(b, p);
    const mask2 = getValidMask(b, p === player ? opponent : player);
    let hasMove1 = false, hasMove2 = false;
    for (let i = 0; i < ACTION_SIZE; i++) {
      if (mask1[i] > 0) { hasMove1 = true; break; }
    }
    for (let i = 0; i < ACTION_SIZE; i++) {
      if (mask2[i] > 0) { hasMove2 = true; break; }
    }

    if (hasMove1 || hasMove2) {
      terminalCache.set(k, 0);
      return 0; // Not terminal
    }

    // Game over — count territory
    const territories = getTerritoryMap(b, players);
    const ownScore = territories[player]?.size ?? 0;
    const oppScore = territories[opponent]?.size ?? 0;

    let result: number;
    if (ownScore > oppScore) result = 1;
    else if (oppScore > ownScore) result = -1;
    else result = 0;

    terminalCache.set(k, result);
    return result;
  }

  // Single MCTS simulation: traverse tree, expand leaf, backpropagate
  async function simulate(
    b: Cell[][],
    currentPlayer: PlayerColor,
    currentOpponent: PlayerColor,
    depth: number,
  ): Promise<number> {
    // Check terminal
    if (depth > 50) return 0; // Safety limit

    const terminal = checkTerminal(b, currentPlayer);
    if (terminal !== 0) return terminal;

    const sk = boardKey(b, currentPlayer);
    const validMask = getValidMask(b, currentPlayer);

    // Check if this node has been expanded
    let nodeMap = tree.get(sk);
    if (!nodeMap) {
      // Leaf node — expand using neural network
      const { policy, value } = await predict(b, currentPlayer, currentOpponent, players);

      // Mask invalid actions and renormalize
      let sum = 0;
      for (let i = 0; i < ACTION_SIZE; i++) {
        policy[i] *= validMask[i];
        sum += policy[i];
      }
      if (sum > 0) {
        for (let i = 0; i < ACTION_SIZE; i++) policy[i] /= sum;
      } else {
        // All masked — uniform over valid
        let count = 0;
        for (let i = 0; i < ACTION_SIZE; i++) if (validMask[i] > 0) count++;
        if (count > 0) {
          for (let i = 0; i < ACTION_SIZE; i++) {
            policy[i] = validMask[i] > 0 ? 1 / count : 0;
          }
        }
      }

      // Create nodes for valid actions
      nodeMap = new Map();
      for (let i = 0; i < ACTION_SIZE; i++) {
        if (validMask[i] > 0) {
          nodeMap.set(i, { n: 0, w: 0, q: 0, p: policy[i] });
        }
      }
      tree.set(sk, nodeMap);

      // Return value from current player's perspective, flip to root player's perspective
      return currentPlayer === player ? value : -value;
    }

    // Select action with highest UCB
    let bestAction = -1;
    let bestUcb = -Infinity;
    let totalN = 0;
    for (const [, node] of nodeMap) totalN += node.n;
    const sqrtTotal = Math.sqrt(totalN + 1);

    for (const [action, node] of nodeMap) {
      const ucb = node.q + CPUCT * node.p * sqrtTotal / (1 + node.n);
      if (ucb > bestUcb) {
        bestUcb = ucb;
        bestAction = action;
      }
    }

    if (bestAction === -1) return 0;

    // Apply action and recurse
    const nextBoard = applyAction(b, currentPlayer, bestAction);
    const value = await simulate(nextBoard, currentOpponent, currentPlayer, depth + 1);

    // Backpropagate — value is from root player's perspective
    const node = nodeMap.get(bestAction)!;
    // Flip value if this node's player is not the root player
    const nodeValue = currentPlayer === player ? value : -value;
    node.n += 1;
    node.w += nodeValue;
    node.q = node.w / node.n;

    return value;
  }

  // Run simulations
  for (let i = 0; i < numSimulations; i++) {
    await simulate(board, player, opponent, 0);
  }

  // Extract visit counts for root actions
  const rootKey = boardKey(board, player);
  const rootNodes = tree.get(rootKey);
  const visits = new Int32Array(ACTION_SIZE);

  if (rootNodes) {
    for (const [action, node] of rootNodes) {
      visits[action] = node.n;
    }
  }

  // Pick action with most visits
  let bestAction = 0;
  let bestVisits = 0;
  for (let i = 0; i < ACTION_SIZE; i++) {
    if (visits[i] > bestVisits) {
      bestVisits = visits[i];
      bestAction = i;
    }
  }

  return { actionIdx: bestAction, visits };
}
