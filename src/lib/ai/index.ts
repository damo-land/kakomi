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
    return computeAIMove(board, aiPlayer, players, 'advanced');
  }

  const res = await fetch('/api/ai/move', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ board, player: aiPlayer, players }),
  });

  if (!res.ok) return null;

  const { action } = await res.json();
  return action as PlayerAction;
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
