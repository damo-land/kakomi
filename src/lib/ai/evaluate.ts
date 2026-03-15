import { Cell, PlayerColor, Pos } from '@/lib/types';
import { getPlayerStones } from '@/utils/board';
import { getLegalMoves } from '@/utils/move';
import { getTerritoryMap } from '@/utils/territory';
import { computeInfluenceMap, countInfluence } from './influence';
import { EvalWeights } from './types';

/**
 * Count reachable empty cells from a position using unbounded BFS (respecting walls).
 * Used for escape region sizing.
 */
function countReachableEmpty(board: Cell[][], from: Pos): number {
  const size = board.length;
  const reachable = getLegalMoves(board, from, size * size);
  // getLegalMoves includes the starting position
  return reachable.length - 1;
}

/**
 * Compute mobility stats for a set of stones.
 */
function getMobilityStats(board: Cell[][], stones: Pos[]) {
  let total = 0;
  const perStone: number[] = [];
  for (const stone of stones) {
    const moves = getLegalMoves(board, stone);
    perStone.push(moves.length);
    total += moves.length;
  }
  return { total, perStone };
}

export interface EvalResult {
  territory: number;
  potentialTerritory: number;
  mobility: number;
  wallQuality: number;
  stoneSpreading: number;
  mobilityPenalty: number;
  total: number;
}

/**
 * Evaluate a board state from the perspective of a given AI player.
 * The score is RELATIVE: AI's advantage minus opponents' advantage.
 */
export function evaluateBoard(
  board: Cell[][],
  aiPlayer: PlayerColor,
  players: PlayerColor[],
  weights: EvalWeights,
  territoryBefore?: number,
): EvalResult {
  const opponents = players.filter(p => p !== aiPlayer);
  const aiStones = getPlayerStones(board, aiPlayer);

  // --- Territory (relative) ---
  const territories = getTerritoryMap(board, players);
  const aiTerritory = territories[aiPlayer]?.size ?? 0;
  let oppTerritory = 0;
  for (const opp of opponents) {
    oppTerritory += territories[opp]?.size ?? 0;
  }
  const territory = aiTerritory - oppTerritory;

  // --- Potential territory / influence (relative) ---
  const influenceMap = computeInfluenceMap(board, players);
  const aiInfluence = countInfluence(influenceMap, aiPlayer);
  let oppInfluence = 0;
  for (const opp of opponents) {
    oppInfluence += countInfluence(influenceMap, opp);
  }
  const potentialTerritory = aiInfluence - (oppInfluence / Math.max(opponents.length, 1));

  // --- Mobility (relative) ---
  const aiMobility = getMobilityStats(board, aiStones);
  let oppMobilityTotal = 0;
  for (const opp of opponents) {
    const oppStones = getPlayerStones(board, opp);
    oppMobilityTotal += getMobilityStats(board, oppStones).total;
  }
  const mobility = aiMobility.total - (oppMobilityTotal / Math.max(opponents.length, 1));

  // --- Mobility penalty (hard, not weighted) ---
  let mobilityPenalty = 0;
  for (let i = 0; i < aiStones.length; i++) {
    const m = aiMobility.perStone[i];
    if (m <= 1) {
      mobilityPenalty -= 15;
    } else if (m === 2) {
      mobilityPenalty -= 8;
    }
  }
  if (aiMobility.total < 6) {
    mobilityPenalty -= 5;
  }
  // Escape region sizing
  for (const stone of aiStones) {
    const reachable = countReachableEmpty(board, stone);
    if (reachable < 3) {
      mobilityPenalty -= 20;
    }
  }

  // --- Wall quality: delta in AI territory from before to after ---
  let wallQuality = 0;
  if (territoryBefore !== undefined) {
    const delta = aiTerritory - territoryBefore;
    // Positive delta means the wall created/expanded territory
    wallQuality = delta * 3;
    // Also reward if opponent territory decreased (opponent had territory before
    // that is no longer counted — though this is rare from a single wall)
  }
  // Penalize if wall reduced own stone mobility (any stone with <=2 moves is bad)
  for (let i = 0; i < aiStones.length; i++) {
    if (aiMobility.perStone[i] <= 2) {
      wallQuality -= 1;
    }
  }

  // --- Stone spreading: average pairwise Manhattan distance ---
  let stoneSpreading = 0;
  if (aiStones.length >= 2) {
    let totalDist = 0;
    let pairs = 0;
    for (let i = 0; i < aiStones.length; i++) {
      for (let j = i + 1; j < aiStones.length; j++) {
        totalDist += Math.abs(aiStones[i].x - aiStones[j].x) + Math.abs(aiStones[i].y - aiStones[j].y);
        pairs++;
      }
    }
    stoneSpreading = totalDist / pairs;
  }

  const total =
    weights.territory * territory +
    weights.potentialTerritory * potentialTerritory +
    weights.mobility * mobility +
    weights.wallQuality * wallQuality +
    weights.stoneSpreading * stoneSpreading +
    mobilityPenalty;

  return {
    territory,
    potentialTerritory,
    mobility,
    wallQuality,
    stoneSpreading,
    mobilityPenalty,
    total,
  };
}

/**
 * Simple evaluation for stone placement phase.
 * Prefer cells that maximize spread and aren't adjacent to opponent stones.
 */
export function evaluatePlacement(
  board: Cell[][],
  pos: Pos,
  aiPlayer: PlayerColor,
  players: PlayerColor[],
): number {
  const size = board.length;
  const aiStones = getPlayerStones(board, aiPlayer);

  // Prefer distance from edges (center is better)
  const centerX = (size - 1) / 2;
  const centerY = (size - 1) / 2;
  const distFromCenter = Math.abs(pos.x - centerX) + Math.abs(pos.y - centerY);
  const centerScore = (size - distFromCenter) / size;

  // Prefer distance from existing AI stones (spread out)
  let minDistToOwn = Infinity;
  for (const stone of aiStones) {
    const dist = Math.abs(pos.x - stone.x) + Math.abs(pos.y - stone.y);
    minDistToOwn = Math.min(minDistToOwn, dist);
  }
  const spreadScore = aiStones.length > 0 ? Math.min(minDistToOwn / size, 1) : 0;

  // Penalize being adjacent to opponent stones
  let adjacentOpponents = 0;
  const dirs = [{ x: 0, y: -1 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 1, y: 0 }];
  for (const dir of dirs) {
    const nx = pos.x + dir.x;
    const ny = pos.y + dir.y;
    if (nx >= 0 && nx < size && ny >= 0 && ny < size) {
      const stone = board[ny][nx].stone;
      if (stone && stone !== aiPlayer && players.includes(stone)) {
        adjacentOpponents++;
      }
    }
  }

  return centerScore * 2 + spreadScore * 3 - adjacentOpponents * 1.5;
}
