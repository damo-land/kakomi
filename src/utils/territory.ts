import { Cell, Pos, PlayerColor, Handicaps, posKey } from '@/lib/types';
import { isWallBetween } from './wall';

export interface Region {
  cells: Set<string>;
  borderColors: Set<PlayerColor>;
}

const DIRECTIONS: Pos[] = [
  { x: 0, y: -1 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 1, y: 0 },
];

export function floodRegions(board: Cell[][]): Region[] {
  const size = board.length;
  const visited = new Set<string>();
  const regions: Region[] = [];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (board[y][x].stone !== null) continue;
      const key = posKey({ x, y });
      if (visited.has(key)) continue;

      const region: Region = { cells: new Set(), borderColors: new Set() };
      const queue: Pos[] = [{ x, y }];
      visited.add(key);
      region.cells.add(key);

      while (queue.length > 0) {
        const pos = queue.shift()!;

        for (const dir of DIRECTIONS) {
          const next: Pos = { x: pos.x + dir.x, y: pos.y + dir.y };

          if (next.x < 0 || next.x >= size || next.y < 0 || next.y >= size) continue;
          if (isWallBetween(board, pos, next)) continue;

          const nextKey = posKey(next);

          if (board[next.y][next.x].stone !== null) {
            region.borderColors.add(board[next.y][next.x].stone!);
            continue;
          }

          if (visited.has(nextKey)) continue;

          visited.add(nextKey);
          region.cells.add(nextKey);
          queue.push(next);
        }
      }

      regions.push(region);
    }
  }

  return regions;
}

export function getTerritoryMapFromRegions(
  regions: Region[],
  board: Cell[][],
  players: PlayerColor[],
): Partial<Record<PlayerColor, Set<string>>> {
  const size = board.length;
  const result: Partial<Record<PlayerColor, Set<string>>> = Object.fromEntries(players.map(p => [p, new Set<string>()]));

  for (const region of regions) {
    if (region.borderColors.size === 1) {
      const owner = [...region.borderColors][0];
      if (result[owner]) {
        for (const key of region.cells) {
          result[owner]!.add(key);
        }
      }
    }
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const stone = board[y][x].stone;
      if (stone && result[stone]) {
        result[stone]!.add(posKey({ x, y }));
      }
    }
  }

  return result;
}

export function getTerritoryMap(board: Cell[][], players: PlayerColor[]): Partial<Record<PlayerColor, Set<string>>> {
  const regions = floodRegions(board);
  return getTerritoryMapFromRegions(regions, board, players);
}

/**
 * Returns the set of all empty cells that are "resolved" — either owned by
 * a single player (territory) or sealed off with no reachable stones
 * (neutral locked regions). Used for game-end detection.
 */
export function getResolvedCells(board: Cell[][]): Set<string> {
  const regions = floodRegions(board);
  const resolved = new Set<string>();

  for (const region of regions) {
    // Owned by exactly one player — claimed territory
    if (region.borderColors.size === 1) {
      for (const key of region.cells) {
        resolved.add(key);
      }
      continue;
    }

    // Contested (2+ border colors) — not resolved, players can still fight over it
    if (region.borderColors.size >= 2) {
      continue;
    }

    // borderColors.size === 0: no stones touch this region at all.
    // It's walled off — dead space, no one can claim it. Count as resolved.
    for (const key of region.cells) {
      resolved.add(key);
    }
  }

  return resolved;
}

export function calculateScores(territories: Partial<Record<PlayerColor, Set<string>>>, players: PlayerColor[], handicaps: Handicaps = {}): Partial<Record<PlayerColor, number>> {
  const scores: Partial<Record<PlayerColor, number>> = {};
  for (const p of players) {
    scores[p] = (territories[p]?.size ?? 0) + (handicaps[p] ?? 0);
  }
  return scores;
}

export function getLargestTerritory(board: Cell[][], player: PlayerColor): number {
  const regions = floodRegions(board);
  let largest = 0;

  for (const region of regions) {
    if (region.borderColors.size === 1 && region.borderColors.has(player)) {
      largest = Math.max(largest, region.cells.size);
    }
  }

  return largest;
}
