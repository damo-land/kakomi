import { Cell, PlayerAction, PlayerColor, Pos } from '@/lib/types';
import { cloneBoard, getPlayerStones } from '@/utils/board';
import { getLegalMoves } from '@/utils/move';
import { getLegalWallActions, placeWall } from '@/utils/wall';
import { getTerritoryMap } from '@/utils/territory';
import { evaluateBoard, evaluatePlacement } from './evaluate';
import { AIConfig } from './types';

interface ScoredAction {
  action: PlayerAction;
  score: number;
}

/**
 * Get AI territory count before a wall is placed (for wall quality delta).
 */
function getAITerritory(board: Cell[][], aiPlayer: PlayerColor, players: PlayerColor[]): number {
  const territories = getTerritoryMap(board, players);
  return territories[aiPlayer]?.size ?? 0;
}

/**
 * Enumerate all legal actions for a player on a given board.
 * Returns array of { action, boardAfter } for further evaluation.
 */
function enumerateActions(
  board: Cell[][],
  player: PlayerColor,
): { action: PlayerAction; boardAfter: Cell[][] }[] {
  const stones = getPlayerStones(board, player);
  const results: { action: PlayerAction; boardAfter: Cell[][] }[] = [];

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

      for (const wall of walls) {
        const boardAfterWall = cloneBoard(boardAfterMove);
        placeWall(boardAfterWall, wall, player);

        results.push({
          action: { from, to, wall },
          boardAfter: boardAfterWall,
        });
      }
    }
  }

  return results;
}

/**
 * Evaluate a single action at depth-1 (greedy).
 */
function evaluateAction(
  boardBeforeWall: Cell[][],
  boardAfterWall: Cell[][],
  aiPlayer: PlayerColor,
  players: PlayerColor[],
  config: AIConfig,
): number {
  const territoryBefore = getAITerritory(boardBeforeWall, aiPlayer, players);
  const result = evaluateBoard(boardAfterWall, aiPlayer, players, config.weights, territoryBefore);
  return result.total;
}

/**
 * Get the next player in turn order after the given player.
 */
function getNextPlayer(player: PlayerColor, players: PlayerColor[]): PlayerColor {
  const idx = players.indexOf(player);
  return players[(idx + 1) % players.length];
}

/**
 * Recursive minimax from the AI's perspective.
 * - depthRemaining=0: leaf evaluation
 * - odd depths (opponent's turn): minimize AI score
 * - even depths (AI's turn): maximize AI score
 *
 * `currentPlayer` alternates each level. The score is always from `aiPlayer`'s POV.
 * `topN` limits how many candidates are explored at each level (0 = all).
 */
function minimax(
  board: Cell[][],
  aiPlayer: PlayerColor,
  currentPlayer: PlayerColor,
  players: PlayerColor[],
  config: AIConfig,
  depthRemaining: number,
  topN: number,
): number {
  if (depthRemaining === 0) {
    return evaluateBoard(board, aiPlayer, players, config.weights).total;
  }

  const actions = enumerateActions(board, currentPlayer);
  if (actions.length === 0) {
    return evaluateBoard(board, aiPlayer, players, config.weights).total;
  }

  const isMaximizing = currentPlayer === aiPlayer;
  const nextPlayer = getNextPlayer(currentPlayer, players);

  // If topN > 0, pre-sort and prune to top candidates
  let candidates = actions;
  if (topN > 0 && actions.length > topN) {
    const scored = actions.map(a => ({
      ...a,
      quickScore: evaluateBoard(a.boardAfter, aiPlayer, players, config.weights).total,
    }));
    scored.sort((a, b) => isMaximizing ? b.quickScore - a.quickScore : a.quickScore - b.quickScore);
    candidates = scored.slice(0, topN);
  }

  let best = isMaximizing ? -Infinity : Infinity;
  for (const candidate of candidates) {
    const score = minimax(
      candidate.boardAfter,
      aiPlayer,
      nextPlayer,
      players,
      config,
      depthRemaining - 1,
      topN,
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
 * Find the best move for an AI player.
 * Supports depth-1 (beginner) and depth-2 minimax (advanced).
 */
export function findBestAction(
  board: Cell[][],
  aiPlayer: PlayerColor,
  players: PlayerColor[],
  config: AIConfig,
): PlayerAction | null {
  const stones = getPlayerStones(board, aiPlayer);
  const candidates: ScoredAction[] = [];

  for (const from of stones) {
    const moves = getLegalMoves(board, from);

    for (const to of moves) {
      const boardAfterMove = cloneBoard(board);
      if (to.x !== from.x || to.y !== from.y) {
        boardAfterMove[from.y][from.x].stone = null;
        boardAfterMove[to.y][to.x].stone = aiPlayer;
      }

      const walls = getLegalWallActions(boardAfterMove, to);
      if (walls.length === 0) continue;

      for (const wall of walls) {
        const boardAfterWall = cloneBoard(boardAfterMove);
        placeWall(boardAfterWall, wall, aiPlayer);

        const score = evaluateAction(
          boardAfterMove,
          boardAfterWall,
          aiPlayer,
          players,
          config,
        );

        candidates.push({
          action: { from, to, wall },
          score,
        });
      }
    }
  }

  if (candidates.length === 0) return null;

  // Deep search: re-evaluate top candidates with minimax
  if (config.searchDepth > 1 && candidates.length > 1) {
    // Sort by depth-1 score to pick top candidates for deep search
    candidates.sort((a, b) => b.score - a.score);
    const pruneN = config.topCandidatesForDeepSearch > 0
      ? Math.min(config.topCandidatesForDeepSearch, candidates.length)
      : candidates.length;
    const topCandidates = candidates.slice(0, pruneN);

    const nextPlayer = getNextPlayer(aiPlayer, players);
    // Remaining depth after the AI's move (which is already applied)
    const remainingDepth = config.searchDepth - 1;
    // Prune width at each recursive level
    const pruneWidth = config.topCandidatesForDeepSearch || 0;

    for (const candidate of topCandidates) {
      const { from, to, wall } = candidate.action;
      const boardAfterMove = cloneBoard(board);
      if (to.x !== from.x || to.y !== from.y) {
        boardAfterMove[from.y][from.x].stone = null;
        boardAfterMove[to.y][to.x].stone = aiPlayer;
      }
      const boardAfterWall = cloneBoard(boardAfterMove);
      placeWall(boardAfterWall, wall, aiPlayer);

      candidate.score = minimax(
        boardAfterWall,
        aiPlayer,
        nextPlayer,
        players,
        config,
        remainingDepth,
        pruneWidth,
      );
    }

    if (config.noisePercent > 0) {
      const maxScore = Math.max(...topCandidates.map(c => Math.abs(c.score)));
      const noiseRange = (maxScore || 1) * (config.noisePercent / 100);
      for (const candidate of topCandidates) {
        candidate.score += (Math.random() * 2 - 1) * noiseRange;
      }
    }

    topCandidates.sort((a, b) => b.score - a.score);
    const selectN = Math.min(config.topNRandomSelection, topCandidates.length);
    return topCandidates[Math.floor(Math.random() * selectN)].action;
  }

  // Depth-1: apply noise and select
  if (config.noisePercent > 0) {
    const maxScore = Math.max(...candidates.map(c => Math.abs(c.score)));
    const noiseRange = (maxScore || 1) * (config.noisePercent / 100);
    for (const candidate of candidates) {
      candidate.score += (Math.random() * 2 - 1) * noiseRange;
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const topN = Math.min(config.topNRandomSelection, candidates.length);
  return candidates[Math.floor(Math.random() * topN)].action;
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
