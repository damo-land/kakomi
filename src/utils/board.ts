import { Cell, Pos, PlayerColor } from '@/lib/types';

export function createEmptyBoard(size: number): Cell[][] {
  return Array.from({ length: size }, () =>
    Array.from({ length: size }, () => ({
      stone: null,
      wallTop: null,
      wallLeft: null,
    }))
  );
}

export function cloneBoard(board: Cell[][]): Cell[][] {
  return board.map(row => row.map(cell => ({ ...cell })));
}

export function inBounds(pos: Pos, size: number): boolean {
  return pos.x >= 0 && pos.x < size && pos.y >= 0 && pos.y < size;
}

export function getPlacementConfig(boardSize: number, playerCount: number) {
  if (playerCount === 2) {
    return { stonesPerPlayer: 4, fixedPerPlayer: 2 };
  }
  // 3-4 players: no fixed stones, all placed openly
  return { stonesPerPlayer: boardSize === 13 ? 3 : 2, fixedPerPlayer: 0 };
}

export function getInitialPlacements(boardSize: number, players: PlayerColor[]): Partial<Record<PlayerColor, Pos[]>> {
  if (players.length !== 2) return {};

  const offset = boardSize === 7 ? 1 : boardSize === 9 ? 2 : 2;
  const max = boardSize - 1 - offset;

  return {
    R: [{ x: offset, y: offset }, { x: max, y: max }],
    B: [{ x: max, y: offset }, { x: offset, y: max }],
  };
}

export function placingOrder(players: PlayerColor[], boardSize: number): PlayerColor[] {
  const { stonesPerPlayer, fixedPerPlayer } = getPlacementConfig(boardSize, players.length);
  const freePerPlayer = stonesPerPlayer - fixedPerPlayer;
  const order: PlayerColor[] = [];
  for (let round = 0; round < freePerPlayer; round++) {
    if (round % 2 === 0) order.push(...players);
    else order.push(...[...players].reverse());
  }
  return order;
}

export function getAllStones(board: Cell[][]): { pos: Pos; color: PlayerColor }[] {
  const size = board.length;
  const stones: { pos: Pos; color: PlayerColor }[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (board[y][x].stone) {
        stones.push({ pos: { x, y }, color: board[y][x].stone! });
      }
    }
  }
  return stones;
}

export function getPlayerStones(board: Cell[][], player: PlayerColor): Pos[] {
  const size = board.length;
  const stones: Pos[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (board[y][x].stone === player) {
        stones.push({ x, y });
      }
    }
  }
  return stones;
}
