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
