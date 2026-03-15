import { Cell, PlayerColor, Pos, WallAction, WallSide } from '@/lib/types';

export function isWallBetween(board: Cell[][], from: Pos, to: Pos): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;

  if (dx === 1 && dy === 0) {
    return board[to.y][to.x].wallLeft !== null;
  }
  if (dx === -1 && dy === 0) {
    return board[from.y][from.x].wallLeft !== null;
  }
  if (dx === 0 && dy === 1) {
    return board[to.y][to.x].wallTop !== null;
  }
  if (dx === 0 && dy === -1) {
    return board[from.y][from.x].wallTop !== null;
  }

  return false;
}

export function getWallOwner(board: Cell[][], from: Pos, to: Pos): PlayerColor | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;

  if (dx === 1) return board[to.y][to.x].wallLeft;
  if (dx === -1) return board[from.y][from.x].wallLeft;
  if (dy === 1) return board[to.y][to.x].wallTop;
  if (dy === -1) return board[from.y][from.x].wallTop;

  return null;
}

export function placeWall(board: Cell[][], action: WallAction, player: PlayerColor): void {
  const { pos, side } = action;
  const size = board.length;

  switch (side) {
    case 'top':
      board[pos.y][pos.x].wallTop = player;
      break;
    case 'bottom':
      if (pos.y + 1 < size) {
        board[pos.y + 1][pos.x].wallTop = player;
      }
      break;
    case 'left':
      board[pos.y][pos.x].wallLeft = player;
      break;
    case 'right':
      if (pos.x + 1 < size) {
        board[pos.y][pos.x + 1].wallLeft = player;
      }
      break;
  }
}

function isWallOccupied(board: Cell[][], pos: Pos, side: WallSide): boolean {
  const size = board.length;

  switch (side) {
    case 'top':
      if (pos.y === 0) return true;
      return board[pos.y][pos.x].wallTop !== null;
    case 'bottom':
      if (pos.y === size - 1) return true;
      return board[pos.y + 1][pos.x].wallTop !== null;
    case 'left':
      if (pos.x === 0) return true;
      return board[pos.y][pos.x].wallLeft !== null;
    case 'right':
      if (pos.x === size - 1) return true;
      return board[pos.y][pos.x + 1].wallLeft !== null;
  }
}

export function getLegalWallActions(board: Cell[][], pos: Pos): WallAction[] {
  const sides: WallSide[] = ['top', 'bottom', 'left', 'right'];
  return sides
    .filter(side => !isWallOccupied(board, pos, side))
    .map(side => ({ pos, side }));
}

export type WallEdgeInfo = { present: boolean; owner: PlayerColor | 'edge' | null };

export function getWallEdges(board: Cell[][], x: number, y: number): Record<WallSide, WallEdgeInfo> {
  const size = board.length;

  return {
    top: y === 0
      ? { present: true, owner: 'edge' }
      : { present: board[y][x].wallTop !== null, owner: board[y][x].wallTop },
    bottom: y === size - 1
      ? { present: true, owner: 'edge' }
      : y + 1 < size
        ? { present: board[y + 1][x].wallTop !== null, owner: board[y + 1][x].wallTop }
        : { present: false, owner: null },
    left: x === 0
      ? { present: true, owner: 'edge' }
      : { present: board[y][x].wallLeft !== null, owner: board[y][x].wallLeft },
    right: x === size - 1
      ? { present: true, owner: 'edge' }
      : x + 1 < size
        ? { present: board[y][x + 1].wallLeft !== null, owner: board[y][x + 1].wallLeft }
        : { present: false, owner: null },
  };
}
