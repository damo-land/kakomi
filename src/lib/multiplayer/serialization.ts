import type { PlayerAction, PlayerColor, Pos, WallAction } from '@/lib/types';
import type { SerializedMove } from '@/lib/supabase/types';

export function serializeAction(
  action: PlayerAction,
  player: PlayerColor,
  turn: number,
  gameStartTime: number,
): SerializedMove {
  return {
    turn,
    player,
    from: [action.from.x, action.from.y],
    to: [action.to.x, action.to.y],
    wall: {
      pos: [action.wall.pos.x, action.wall.pos.y],
      side: action.wall.side,
    },
    timestamp: Date.now() - gameStartTime,
  };
}

export function deserializeAction(move: SerializedMove): PlayerAction {
  return {
    from: { x: move.from[0], y: move.from[1] },
    to: { x: move.to[0], y: move.to[1] },
    wall: {
      pos: { x: move.wall.pos[0], y: move.wall.pos[1] },
      side: move.wall.side as PlayerAction['wall']['side'],
    },
  };
}

export function serializePlacement(
  pos: Pos,
  player: PlayerColor,
  turn: number,
  gameStartTime: number,
): SerializedMove {
  return {
    turn,
    player,
    from: [pos.x, pos.y],
    to: [pos.x, pos.y],
    wall: { pos: [0, 0], side: 'none' },
    timestamp: Date.now() - gameStartTime,
  };
}

export function serializeResign(
  player: PlayerColor,
  turn: number,
  gameStartTime: number,
): SerializedMove {
  return {
    turn,
    player,
    from: [0, 0],
    to: [0, 0],
    wall: { pos: [0, 0], side: 'resign' },
    timestamp: Date.now() - gameStartTime,
  };
}

/** What a stored move is. Resigns are stored with wall.side 'resign';
 *  placements with from === to and wall.side 'none'; anything else is a turn. */
export function classifyMove(move: SerializedMove): 'resign' | 'placement' | 'action' {
  if (move.wall.side === 'resign') return 'resign';
  if (move.from[0] === move.to[0] && move.from[1] === move.to[1] && move.wall.side === 'none') return 'placement';
  return 'action';
}

/** Turn number for a forfeit recorded on behalf of an absent player. Offset far
 *  past any real turn, so it can never collide with a move of theirs that was
 *  still in flight (per-sender de-duplication is by turn). */
export const FORFEIT_TURN_OFFSET = 1_000_000;
