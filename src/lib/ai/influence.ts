import { Cell, PlayerColor, Pos, posKey } from '@/lib/types';
import { isWallBetween } from '@/utils/wall';

const DIRECTIONS: Pos[] = [
  { x: 0, y: -1 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 1, y: 0 },
];

/**
 * Multi-source BFS from all stones simultaneously.
 * Each empty cell gets labeled with the closest player (respecting walls).
 * Ties = null (neutral). Returns a map of posKey -> PlayerColor.
 */
export function computeInfluenceMap(
  board: Cell[][],
  players: PlayerColor[],
): Map<string, PlayerColor | null> {
  const size = board.length;
  const distance = new Map<string, number>();
  const owner = new Map<string, PlayerColor | null>();
  const queue: { pos: Pos; dist: number; player: PlayerColor }[] = [];

  // Seed BFS from all stones
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const stone = board[y][x].stone;
      if (stone && players.includes(stone)) {
        const key = posKey({ x, y });
        distance.set(key, 0);
        owner.set(key, stone);
        queue.push({ pos: { x, y }, dist: 0, player: stone });
      }
    }
  }

  let head = 0;
  while (head < queue.length) {
    const { pos, dist, player } = queue[head++];

    for (const dir of DIRECTIONS) {
      const next: Pos = { x: pos.x + dir.x, y: pos.y + dir.y };
      if (next.x < 0 || next.x >= size || next.y < 0 || next.y >= size) continue;
      if (isWallBetween(board, pos, next)) continue;
      if (board[next.y][next.x].stone !== null) continue;

      const nextKey = posKey(next);
      const nextDist = dist + 1;
      const existing = distance.get(nextKey);

      if (existing === undefined) {
        distance.set(nextKey, nextDist);
        owner.set(nextKey, player);
        queue.push({ pos: next, dist: nextDist, player });
      } else if (existing === nextDist && owner.get(nextKey) !== player) {
        // Tie — mark as neutral
        owner.set(nextKey, null);
      }
    }
  }

  return owner;
}

/**
 * Count cells where the given player is the closest (influence owner).
 */
export function countInfluence(
  influenceMap: Map<string, PlayerColor | null>,
  player: PlayerColor,
): number {
  let count = 0;
  for (const p of influenceMap.values()) {
    if (p === player) count++;
  }
  return count;
}
