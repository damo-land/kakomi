import { Cell, PlayerColor, Pos, posKey, parseKey } from '@/lib/types';
import { isWallBetween, getWallOwner } from '@/utils/wall';
import { Region, floodRegions } from '@/utils/territory';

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

// --- Wall-Based Regional Control (WBRC) ---

export interface RegionAnalysis {
  cells: Set<string>;
  perimeterTotal: number;
  perimeterByPlayer: Map<PlayerColor, number>;
  boardEdges: number;
  controlScores: Map<PlayerColor, number>;
}

/**
 * Analyze regions by boundary ownership. For each region, compute what fraction
 * of its boundary perimeter belongs to each player (walls + stones + board edges).
 * Board edges are attributed proportionally to players sealing the rest.
 */
export function analyzeRegions(
  board: Cell[][],
  players: PlayerColor[],
  regions?: Region[],
): RegionAnalysis[] {
  const size = board.length;
  const computedRegions = regions ?? floodRegions(board);
  const results: RegionAnalysis[] = [];

  for (const region of computedRegions) {
    const perimeterByPlayer = new Map<PlayerColor, number>();
    for (const p of players) perimeterByPlayer.set(p, 0);
    let perimeterTotal = 0;
    let boardEdges = 0;

    for (const key of region.cells) {
      const pos = parseKey(key);

      for (const dir of DIRECTIONS) {
        const neighbor: Pos = { x: pos.x + dir.x, y: pos.y + dir.y };

        // Off-board edge
        if (neighbor.x < 0 || neighbor.x >= size || neighbor.y < 0 || neighbor.y >= size) {
          boardEdges++;
          perimeterTotal++;
          continue;
        }

        const neighborKey = posKey(neighbor);

        // Same region (open edge) — not a boundary
        if (region.cells.has(neighborKey)) continue;

        perimeterTotal++;

        // Wall between pos and neighbor
        if (isWallBetween(board, pos, neighbor)) {
          const wallOwner = getWallOwner(board, pos, neighbor);
          if (wallOwner && perimeterByPlayer.has(wallOwner)) {
            perimeterByPlayer.set(wallOwner, perimeterByPlayer.get(wallOwner)! + 1);
          }
          continue;
        }

        // Stone boundary
        const stone = board[neighbor.y][neighbor.x].stone;
        if (stone && perimeterByPlayer.has(stone)) {
          perimeterByPlayer.set(stone, perimeterByPlayer.get(stone)! + 1);
        }
      }
    }

    // Attribute board edges proportionally to players sealing the rest
    const playerEdgesTotal = perimeterTotal - boardEdges;
    if (boardEdges > 0 && playerEdgesTotal > 0) {
      for (const p of players) {
        const playerShare = perimeterByPlayer.get(p) ?? 0;
        const ratio = playerShare / playerEdgesTotal;
        perimeterByPlayer.set(p, playerShare + boardEdges * ratio);
      }
    }

    // Compute control scores with quadratic scaling
    const controlScores = new Map<PlayerColor, number>();
    const effectivePerimeter = perimeterTotal;
    if (effectivePerimeter > 0) {
      for (const p of players) {
        const ratio = (perimeterByPlayer.get(p) ?? 0) / effectivePerimeter;
        controlScores.set(p, ratio * ratio); // quadratic scaling
      }
    }

    results.push({
      cells: region.cells,
      perimeterTotal,
      perimeterByPlayer,
      boardEdges,
      controlScores,
    });
  }

  return results;
}

/**
 * Sum fractional territory value across all regions for one player.
 * Value = regionSize * controlScore, discounted by number of competing players.
 */
export function computePlayerRegionalValue(
  analyses: RegionAnalysis[],
  player: PlayerColor,
): number {
  let total = 0;
  for (const analysis of analyses) {
    const controlScore = analysis.controlScores.get(player) ?? 0;
    if (controlScore > 0) {
      // Count how many players have meaningful control (>5%)
      let competitors = 0;
      for (const [, score] of analysis.controlScores) {
        if (score > 0.0025) competitors++; // 0.05^2 = 0.0025
      }
      const discount = competitors > 1 ? 1 / competitors : 1;
      total += analysis.cells.size * controlScore * discount;
    }
  }
  return total;
}
