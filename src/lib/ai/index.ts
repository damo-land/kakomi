import { Cell, PlayerAction, PlayerColor, Pos } from '@/lib/types';
import { getPlayerStones } from '@/utils/board';
import { AIDifficulty, DIFFICULTY_CONFIGS } from './types';
import { findBestAction, findBestPlacement } from './search';

export type { AIDifficulty, AIPlayerConfig } from './types';

/**
 * Compute the best action for an AI player during the action phase.
 * Returns a complete PlayerAction (from, to, wall) or null if no action available.
 */
export function computeAIMove(
  board: Cell[][],
  aiPlayer: PlayerColor,
  players: PlayerColor[],
  difficulty: AIDifficulty = 'beginner',
): PlayerAction | null {
  const config = DIFFICULTY_CONFIGS[difficulty];
  return findBestAction(board, aiPlayer, players, config);
}

/**
 * Compute the best action using the neural network + MCTS (expert difficulty).
 * Async because ONNX inference is async.
 */
export async function computeExpertMove(
  board: Cell[][],
  aiPlayer: PlayerColor,
  players: PlayerColor[],
): Promise<PlayerAction | null> {
  // Only works for 2-player 7×7 games
  if (board.length !== 7 || players.length !== 2) {
    // Fall back to advanced AI for non-7×7 boards
    return computeAIMove(board, aiPlayer, players, 'advanced');
  }

  const { mctsSearch } = await import('./mcts');
  const { decodeNeuralAction } = await import('./neural');

  const opponent = players.find(p => p !== aiPlayer)!;
  const { actionIdx } = await mctsSearch(board, aiPlayer, opponent, players, 50);

  const stones = getPlayerStones(board, aiPlayer);
  const decoded = decodeNeuralAction(actionIdx, stones);
  if (!decoded) return null;

  return {
    from: decoded.from,
    to: decoded.to,
    wall: { pos: decoded.to, side: decoded.wallSide },
  };
}

/**
 * Compute the best stone placement for an AI player during the placing phase.
 */
export function computeAIPlacement(
  board: Cell[][],
  aiPlayer: PlayerColor,
  players: PlayerColor[],
): Pos | null {
  return findBestPlacement(board, aiPlayer, players);
}
