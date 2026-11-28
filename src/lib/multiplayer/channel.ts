import type { PlayerColor } from '@/lib/types';
import type { SerializedMove } from '@/lib/supabase/types';

/**
 * Message types broadcast over Supabase Realtime channels.
 * Each game uses channel name `game:{gameId}`.
 */
export type GameMessage =
  | { type: 'action'; move: SerializedMove; player: PlayerColor; seq: number }
  | { type: 'placement'; pos: [number, number]; player: PlayerColor; turn: number; seq: number }
  | { type: 'resign'; player: PlayerColor; seq: number }
  | { type: 'rematch_request'; player: PlayerColor }
  | { type: 'rematch_accept'; player: PlayerColor; gameId: string }
  | { type: 'rematch_decline'; player: PlayerColor }
  | { type: 'left'; player: PlayerColor }
  /** `player` was gone past their return window; sent by someone who stayed. */
  | { type: 'forfeit'; player: PlayerColor };

export const GAME_CHANNEL_PREFIX = 'game:';

export function gameChannelName(gameId: string): string {
  return `${GAME_CHANNEL_PREFIX}${gameId}`;
}
