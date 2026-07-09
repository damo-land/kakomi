import { Cell, Handicaps, PlayerAction, PlayerColor, Pos } from '@/lib/types';
import { getPlayerStones } from '@/utils/board';
import { apiFetch } from '@/lib/api';
import { AIDifficulty, DIFFICULTY_CONFIGS } from './types';
import { findBestAction, findBestPlacement } from './search';

export type { AIDifficulty, AIPlayerConfig } from './types';

/**
 * Use the neural net for the expert AI's stone placements.
 * KEEP false until a model trained with the fixed placement search ships —
 * the pre-fix models learned placements from sign-inverted search values,
 * so their placement head is worse than the heuristic.
 */
export const EXPERT_NET_PLACEMENT = false;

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

export interface ExpertMoveResult {
  action: PlayerAction | null;
  /** Root value from the AI's perspective, [-1, 1]. Used for resign logic. */
  value: number | null;
}

/**
 * Compute the best action using the neural network + MCTS (expert difficulty).
 * Async because ONNX inference is async.
 */
export async function computeExpertMove(
  board: Cell[][],
  aiPlayer: PlayerColor,
  players: PlayerColor[],
  handicaps: Handicaps = {},
): Promise<ExpertMoveResult> {
  // Only works for 2-player 7×7 games
  if (board.length !== 7 || players.length !== 2) {
    return { action: computeAIMove(board, aiPlayer, players, 'advanced'), value: null };
  }

  const res = await apiFetch('/api/ai/move', {
    method: 'POST',
    body: JSON.stringify({ board, player: aiPlayer, players, handicaps }),
  });

  if (!res.ok) return { action: null, value: null };

  const { action, value } = await res.json();
  return { action: action as PlayerAction, value: typeof value === 'number' ? value : null };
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

/**
 * Expert placement via the neural net's placement head (server-side).
 * Falls back to the heuristic when disabled or on any failure.
 */
export async function computeExpertPlacement(
  board: Cell[][],
  aiPlayer: PlayerColor,
  players: PlayerColor[],
): Promise<Pos | null> {
  if (!EXPERT_NET_PLACEMENT || board.length !== 7 || players.length !== 2) {
    return findBestPlacement(board, aiPlayer, players);
  }
  try {
    const res = await apiFetch('/api/ai/move', {
      method: 'POST',
      body: JSON.stringify({ board, player: aiPlayer, players, phase: 'placing' }),
    });
    if (!res.ok) return findBestPlacement(board, aiPlayer, players);
    const { place } = await res.json();
    if (place && typeof place.x === 'number' && typeof place.y === 'number') {
      return place as Pos;
    }
  } catch {
    // fall through to heuristic
  }
  return findBestPlacement(board, aiPlayer, players);
}
