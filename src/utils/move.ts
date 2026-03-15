import { Cell, Pos, MAX_STEPS, posKey } from '@/lib/types';
import { inBounds } from './board';
import { isWallBetween } from './wall';

const DIRECTIONS: Pos[] = [
  { x: 0, y: -1 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 1, y: 0 },
];

export function getLegalMoves(
  board: Cell[][],
  from: Pos,
  maxSteps: number = MAX_STEPS
): Pos[] {
  const size = board.length;
  const visited = new Set<string>();
  visited.add(posKey(from));

  const queue: { pos: Pos; steps: number }[] = [{ pos: from, steps: 0 }];
  const reachable: Pos[] = [];

  reachable.push(from);

  while (queue.length > 0) {
    const { pos, steps } = queue.shift()!;

    if (steps >= maxSteps) continue;

    for (const dir of DIRECTIONS) {
      const next: Pos = { x: pos.x + dir.x, y: pos.y + dir.y };

      if (!inBounds(next, size)) continue;
      if (visited.has(posKey(next))) continue;
      if (isWallBetween(board, pos, next)) continue;
      if (board[next.y][next.x].stone !== null) continue;

      visited.add(posKey(next));
      reachable.push(next);
      queue.push({ pos: next, steps: steps + 1 });
    }
  }

  return reachable;
}
