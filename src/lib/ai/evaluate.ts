import { Cell, PlayerColor, Pos } from '@/lib/types';
import { getPlayerStones } from '@/utils/board';
import { getLegalMoves } from '@/utils/move';
import { floodRegions, getTerritoryMap, getTerritoryMapFromRegions } from '@/utils/territory';
import { analyzeRegions, computePlayerRegionalValue } from './influence';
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

/**
 * Count total walls placed on the board.
 */
function countWalls(board: Cell[][]): number {
  const size = board.length;
  let count = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (board[y][x].wallTop) count++;
      if (board[y][x].wallLeft) count++;
    }
  }
  return count;
}

/** Territory counts before a move, for wall quality and territory preservation. */
export interface TerritorySnapshot {
  ai: number;
  opp: number;
}

export interface EvalResult {
  territory: number;
  regionalControl: number;
  enclosureBonus: number;
  mobility: number;
  wallQuality: number;
  stoneSpreading: number;
  mobilityPenalty: number;
  territoryPreservation: number;
  idleMovePenalty: number;
  total: number;
}

/** Optional move info for idle-move detection. */
export interface MoveInfo {
  from: Pos;
  to: Pos;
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
  territoryBefore?: TerritorySnapshot,
  moveInfo?: MoveInfo,
): EvalResult {
  const size = board.length;
  const opponents = players.filter(p => p !== aiPlayer);
  const aiStones = getPlayerStones(board, aiPlayer);

  // --- Share floodRegions call for territory and regional control ---
  const regions = floodRegions(board);
  const territories = getTerritoryMapFromRegions(regions, board, players);
  const regionAnalyses = analyzeRegions(board, players, regions);

  // --- Territory (relative) ---
  const aiTerritory = territories[aiPlayer]?.size ?? 0;
  let oppTerritory = 0;
  for (const opp of opponents) {
    oppTerritory += territories[opp]?.size ?? 0;
  }
  const territory = aiTerritory - oppTerritory;

  // --- Regional control (replaces Voronoi influence) ---
  const aiRegional = computePlayerRegionalValue(regionAnalyses, aiPlayer);
  let oppRegional = 0;
  for (const opp of opponents) oppRegional += computePlayerRegionalValue(regionAnalyses, opp);
  const regionalControl = aiRegional - (oppRegional / Math.max(opponents.length, 1));

  // --- Enclosure bonus: reward near-complete enclosures ---
  let enclosureBonus = 0;
  for (const analysis of regionAnalyses) {
    const aiControl = analysis.controlScores.get(aiPlayer) ?? 0;
    if (aiControl > 0.49 && analysis.cells.size >= 3) { // 0.49 = 0.7^2 after quadratic
      enclosureBonus += analysis.cells.size * (aiControl - 0.49) * 3;
    }
  }

  // --- Mobility (relative) ---
  const aiMobility = getMobilityStats(board, aiStones);
  let oppMobilityTotal = 0;
  for (const opp of opponents) {
    const oppStones = getPlayerStones(board, opp);
    oppMobilityTotal += getMobilityStats(board, oppStones).total;
  }
  const mobility = aiMobility.total - (oppMobilityTotal / Math.max(opponents.length, 1));

  // --- Mobility penalty (scales down as board fills with walls) ---
  const totalWallSlots = 2 * size * (size - 1);
  const wallFill = countWalls(board) / totalWallSlots;
  const penaltyScale = Math.max(0, 1 - wallFill * 1.5);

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
  mobilityPenalty *= penaltyScale;

  // --- Wall quality: considers both AI territory gain and opponent territory gain ---
  let wallQuality = 0;
  if (territoryBefore !== undefined) {
    const aiDelta = aiTerritory - territoryBefore.ai;
    const oppDelta = oppTerritory - territoryBefore.opp;
    wallQuality = (aiDelta - oppDelta) * 3;
  }
  // Penalize if wall reduced own stone mobility (any stone with <=2 moves is bad)
  for (let i = 0; i < aiStones.length; i++) {
    if (aiMobility.perStone[i] <= 2) {
      wallQuality -= 1;
    }
  }

  // --- Territory preservation: penalize losing own territory from move ---
  let territoryPreservation = 0;
  if (territoryBefore !== undefined) {
    territoryPreservation = aiTerritory - territoryBefore.ai;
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

  // --- Idle move penalty: penalize moving a stone within own territory ---
  let idleMovePenalty = 0;
  if (moveInfo) {
    const fromKey = `${moveInfo.from.x},${moveInfo.from.y}`;
    const toKey = `${moveInfo.to.x},${moveInfo.to.y}`;
    const aiTerritorySet = territories[aiPlayer];
    // If both from and to are inside AI's settled territory, the move is wasteful
    if (aiTerritorySet && aiTerritorySet.has(fromKey) && aiTerritorySet.has(toKey)) {
      idleMovePenalty = -12;
    }
    // Also penalize staying in place when there are better options
    if (moveInfo.from.x === moveInfo.to.x && moveInfo.from.y === moveInfo.to.y) {
      if (aiTerritorySet && aiTerritorySet.has(fromKey)) {
        idleMovePenalty = -8;
      }
    }
  }

  const total =
    weights.territory * territory +
    weights.regionalControl * regionalControl +
    weights.enclosureBonus * enclosureBonus +
    weights.mobility * mobility +
    weights.wallQuality * wallQuality +
    weights.stoneSpreading * stoneSpreading +
    weights.territoryPreservation * territoryPreservation +
    mobilityPenalty +
    idleMovePenalty;

  return {
    territory,
    regionalControl,
    enclosureBonus,
    mobility,
    wallQuality,
    stoneSpreading,
    mobilityPenalty,
    territoryPreservation,
    idleMovePenalty,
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
