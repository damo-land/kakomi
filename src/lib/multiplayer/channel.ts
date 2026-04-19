import type { PlayerColor } from '@/lib/types';
import type { SerializedMove } from '@/lib/supabase/types';

/**
 * Message types broadcast over Supabase Realtime channels.
 * Each game uses channel name `game:{gameId}`.
 */
export type GameMessage =
  | { type: 'action'; move: SerializedMove; player: PlayerColor }
  | { type: 'placement'; pos: [number, number]; player: PlayerColor; turn: number }
  | { type: 'timeout'; player: PlayerColor }
  | { type: 'resign'; player: PlayerColor }
  | { type: 'ping' };

export const GAME_CHANNEL_PREFIX = 'game:';

export function gameChannelName(gameId: string): string {
  return `${GAME_CHANNEL_PREFIX}${gameId}`;
}
