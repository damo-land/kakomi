import { Cell, PlayerAction, PlayerColor, Pos } from '@/lib/types';
import { cloneBoard, getPlayerStones } from '@/utils/board';
import { getLegalMoves } from '@/utils/move';
import { getLegalWallActions, placeWall } from '@/utils/wall';
import { getTerritoryMap } from '@/utils/territory';
import { evaluateBoard, evaluatePlacement, MoveInfo, TerritorySnapshot } from './evaluate';
import { AIConfig } from './types';

interface ScoredAction {
  action: PlayerAction;
  boardAfter: Cell[][];
  score: number;
}

/** Sentinel thrown when time runs out during search. */
class TimeoutError extends Error {}

/**
 * Get territory counts for AI and opponents before a wall is placed.
 */
function getTerritorySnapshot(
  board: Cell[][],
  aiPlayer: PlayerColor,
  players: PlayerColor[],
): TerritorySnapshot {
  const territories = getTerritoryMap(board, players);
  const ai = territories[aiPlayer]?.size ?? 0;
  let opp = 0;
  for (const p of players) {
    if (p !== aiPlayer) opp += territories[p]?.size ?? 0;
  }
  return { ai, opp };
}

/**
 * Enumerate all legal actions for a player on a given board.
 * Returns array of { action, boardAfter, score } for further evaluation.
 */
function enumerateAndScore(
  board: Cell[][],
  player: PlayerColor,
  aiPlayer: PlayerColor,
  players: PlayerColor[],
  config: AIConfig,
  deadline: number,
): ScoredAction[] {
  const stones = getPlayerStones(board, player);
  const results: ScoredAction[] = [];

  // Pre-compute AI territory on the original board for idle-move detection
  const preMoveTerritory = player === aiPlayer
    ? getTerritoryMap(board, players)[aiPlayer]
    : undefined;

  for (const from of stones) {
    const moves = getLegalMoves(board, from);

    for (const to of moves) {
      const boardAfterMove = cloneBoard(board);
      if (to.x !== from.x || to.y !== from.y) {
        boardAfterMove[from.y][from.x].stone = null;
        boardAfterMove[to.y][to.x].stone = player;
      }

      const walls = getLegalWallActions(boardAfterMove, to);
      if (walls.length === 0) continue;

      const snapshot = getTerritorySnapshot(boardAfterMove, aiPlayer, players);

      // Build moveInfo for idle-move detection using pre-move territory.
      // A stone's cell isn't in the territory set (occupied cells aren't "empty"),
      // so check adjacency: the stone is "inside" territory if all its neighbours
      // are either territory, walls, edges, or own stones.
      const moveInfo: MoveInfo | undefined = player === aiPlayer
        ? { from, to }
        : undefined;

      // Override: check if from/to are inside settled AI territory on the
      // pre-move board. Since stones occupy cells (not in territory set),
      // check if the stone is surrounded by AI territory / walls / edges.
      let fromInTerritory = false;
      let toInTerritory = false;
      if (preMoveTerritory && moveInfo) {
        fromInTerritory = isSurroundedByTerritory(board, from, aiPlayer, preMoveTerritory);
        toInTerritory = preMoveTerritory.has(`${to.x},${to.y}`)
          || isSurroundedByTerritory(board, to, aiPlayer, preMoveTerritory);
      }

      for (const wall of walls) {
        if (Date.now() > deadline) throw new TimeoutError();

        const boardAfterWall = cloneBoard(boardAfterMove);
        placeWall(boardAfterWall, wall, player);

        // Only pass moveInfo when both from and to are within AI territory
        const effectiveMoveInfo = (fromInTerritory && toInTerritory)
          ? moveInfo
          : undefined;

        const result = evaluateBoard(boardAfterWall, aiPlayer, players, config.weights, snapshot, effectiveMoveInfo);

        results.push({
          action: { from, to, wall },
          boardAfter: boardAfterWall,
          score: result.total,
        });
      }
    }
  }

  return results;
}

/**
 * Check if a stone position is "inside" settled territory — i.e., all
 * walkable neighbours (respecting walls) are either AI territory or AI stones.
 */
function isSurroundedByTerritory(
  board: Cell[][],
  pos: Pos,
  aiPlayer: PlayerColor,
  territorySet: Set<string>,
): boolean {
  const size = board.length;
  const cell = board[pos.y][pos.x];

  // Check each direction: if no wall blocks, the neighbour must be territory or own stone
  // Up
  if (pos.y > 0 && !cell.wallTop) {
    const nKey = `${pos.x},${pos.y - 1}`;
    const nStone = board[pos.y - 1][pos.x].stone;
    if (!territorySet.has(nKey) && nStone !== aiPlayer) return false;
  }
  // Down
  if (pos.y < size - 1 && !board[pos.y + 1][pos.x].wallTop) {
    const nKey = `${pos.x},${pos.y + 1}`;
    const nStone = board[pos.y + 1][pos.x].stone;
    if (!territorySet.has(nKey) && nStone !== aiPlayer) return false;
  }
  // Left
  if (pos.x > 0 && !cell.wallLeft) {
    const nKey = `${pos.x - 1},${pos.y}`;
    const nStone = board[pos.y][pos.x - 1].stone;
    if (!territorySet.has(nKey) && nStone !== aiPlayer) return false;
  }
  // Right
  if (pos.x < size - 1 && !board[pos.y][pos.x + 1].wallLeft) {
    const nKey = `${pos.x + 1},${pos.y}`;
    const nStone = board[pos.y][pos.x + 1].stone;
    if (!territorySet.has(nKey) && nStone !== aiPlayer) return false;
  }

  return true;
}

/**
 * Get the next player in turn order after the given player.
 */
function getNextPlayer(player: PlayerColor, players: PlayerColor[]): PlayerColor {
  const idx = players.indexOf(player);
  return players[(idx + 1) % players.length];
}

/**
 * Recursive minimax from the AI's perspective with time checking.
 * Throws TimeoutError if deadline exceeded.
 */
function minimax(
  board: Cell[][],
  aiPlayer: PlayerColor,
  currentPlayer: PlayerColor,
  players: PlayerColor[],
  config: AIConfig,
  depthRemaining: number,
  pruneWidth: number,
  deadline: number,
): number {
  if (Date.now() > deadline) throw new TimeoutError();

  if (depthRemaining === 0) {
    return evaluateBoard(board, aiPlayer, players, config.weights).total;
  }

  const candidates = enumerateAndScore(board, currentPlayer, aiPlayer, players, config, deadline);
  if (candidates.length === 0) {
    return evaluateBoard(board, aiPlayer, players, config.weights).total;
  }

  const isMaximizing = currentPlayer === aiPlayer;
  const nextPlayer = getNextPlayer(currentPlayer, players);

  // Prune to top candidates if configured
  let selected = candidates;
  if (pruneWidth > 0 && candidates.length > pruneWidth) {
    candidates.sort((a, b) => isMaximizing ? b.score - a.score : a.score - b.score);
    selected = candidates.slice(0, pruneWidth);
  }

  let best = isMaximizing ? -Infinity : Infinity;
  for (const candidate of selected) {
    if (Date.now() > deadline) throw new TimeoutError();

    const score = minimax(
      candidate.boardAfter,
      aiPlayer,
      nextPlayer,
      players,
      config,
      depthRemaining - 1,
      pruneWidth,
      deadline,
    );
    if (isMaximizing) {
      if (score > best) best = score;
    } else {
      if (score < best) best = score;
    }
  }

  return best;
}

/**
 * Find the best move for an AI player using iterative deepening with a time limit.
 * Always completes depth-1 (greedy), then deepens until time runs out.
 */
export function findBestAction(
  board: Cell[][],
  aiPlayer: PlayerColor,
  players: PlayerColor[],
  config: AIConfig,
): PlayerAction | null {
  const deadline = Date.now() + config.timeLimitMs;

  // --- Depth-1: enumerate and score all candidates ---
  let candidates: ScoredAction[];
  try {
    candidates = enumerateAndScore(board, aiPlayer, aiPlayer, players, config, deadline);
  } catch (e) {
    if (e instanceof TimeoutError) return null;
    throw e;
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => b.score - a.score);

  // Apply noise and select best at depth-1 (our baseline result)
  let bestCandidates = applyNoiseAndSort(candidates, config);
  let bestAction = pickFromTopN(bestCandidates, config.topNRandomSelection);

  // --- Iterative deepening: depth 2, 3, ... until time runs out ---
  const nextPlayer = getNextPlayer(aiPlayer, players);
  const pruneWidth = config.pruneWidth || 0;
  let depth = 2;

  while (Date.now() < deadline) {
    const pruneN = pruneWidth > 0
      ? Math.min(pruneWidth, candidates.length)
      : candidates.length;
    const topCandidates = candidates.slice(0, pruneN);

    try {
      for (const candidate of topCandidates) {
        if (Date.now() > deadline) throw new TimeoutError();

        candidate.score = minimax(
          candidate.boardAfter,
          aiPlayer,
          nextPlayer,
          players,
          config,
          depth - 1,
          pruneWidth,
          deadline,
        );
      }

      // Completed this depth — update best result
      bestCandidates = applyNoiseAndSort(topCandidates, config);
      bestAction = pickFromTopN(bestCandidates, config.topNRandomSelection);
      depth++;
    } catch (e) {
      if (e instanceof TimeoutError) break;
      throw e;
    }
  }

  return bestAction;
}

function applyNoiseAndSort(candidates: ScoredAction[], config: AIConfig): ScoredAction[] {
  if (config.noisePercent > 0) {
    const maxScore = Math.max(...candidates.map(c => Math.abs(c.score)));
    const noiseRange = (maxScore || 1) * (config.noisePercent / 100);
    for (const candidate of candidates) {
      candidate.score += (Math.random() * 2 - 1) * noiseRange;
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

function pickFromTopN(candidates: ScoredAction[], topN: number): PlayerAction {
  const n = Math.min(topN, candidates.length);
  return candidates[Math.floor(Math.random() * n)].action;
}

/**
 * Find the best cell for stone placement during the placing phase.
 */
export function findBestPlacement(
  board: Cell[][],
  aiPlayer: PlayerColor,
  players: PlayerColor[],
): Pos | null {
  const size = board.length;
  const candidates: { pos: Pos; score: number }[] = [];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (board[y][x].stone !== null) continue;
      const pos = { x, y };
      const score = evaluatePlacement(board, pos, aiPlayer, players);
      candidates.push({ pos, score });
    }
  }

  // Add noise and pick from top 3
  for (const c of candidates) {
    c.score += (Math.random() * 2 - 1) * 0.5;
  }
  candidates.sort((a, b) => b.score - a.score);

  const topN = Math.min(3, candidates.length);
  if (topN > 0) {
    return candidates[Math.floor(Math.random() * topN)].pos;
  }

  return null;
}
