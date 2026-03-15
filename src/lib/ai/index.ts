import { Cell, PlayerAction, PlayerColor, Pos } from '@/lib/types';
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
 * Compute the best stone placement for an AI player during the placing phase.
 */
export function computeAIPlacement(
  board: Cell[][],
  aiPlayer: PlayerColor,
  players: PlayerColor[],
): Pos | null {
  return findBestPlacement(board, aiPlayer, players);
}
