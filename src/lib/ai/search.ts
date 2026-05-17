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

// ── Transposition table ──

const enum TTFlag { EXACT, LOWER, UPPER }

interface TTEntry {
  score: number;
  depth: number;
  flag: TTFlag;
}

/**
 * Compute a fast hash for a board position + current player.
 * Not cryptographic — just needs to be collision-resistant enough for game tree.
 */
function boardHash(board: Cell[][], player: PlayerColor): string {
  let h = player as string;
  for (let y = 0; y < board.length; y++) {
    for (let x = 0; x < board.length; x++) {
      const c = board[y][x];
      h += (c.stone || '.') + (c.wallTop || '.') + (c.wallLeft || '.');
    }
  }
  return h;
}

// ── Territory helpers ──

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

function isSurroundedByTerritory(
  board: Cell[][],
  pos: Pos,
  aiPlayer: PlayerColor,
  territorySet: Set<string>,
): boolean {
  const size = board.length;
  const cell = board[pos.y][pos.x];

  if (pos.y > 0 && !cell.wallTop) {
    const nKey = `${pos.x},${pos.y - 1}`;
    const nStone = board[pos.y - 1][pos.x].stone;
    if (!territorySet.has(nKey) && nStone !== aiPlayer) return false;
  }
  if (pos.y < size - 1 && !board[pos.y + 1][pos.x].wallTop) {
    const nKey = `${pos.x},${pos.y + 1}`;
    const nStone = board[pos.y + 1][pos.x].stone;
    if (!territorySet.has(nKey) && nStone !== aiPlayer) return false;
  }
  if (pos.x > 0 && !cell.wallLeft) {
    const nKey = `${pos.x - 1},${pos.y}`;
    const nStone = board[pos.y][pos.x - 1].stone;
    if (!territorySet.has(nKey) && nStone !== aiPlayer) return false;
  }
  if (pos.x < size - 1 && !board[pos.y][pos.x + 1].wallLeft) {
    const nKey = `${pos.x + 1},${pos.y}`;
    const nStone = board[pos.y][pos.x + 1].stone;
    if (!territorySet.has(nKey) && nStone !== aiPlayer) return false;
  }

  return true;
}

function getNextPlayer(player: PlayerColor, players: PlayerColor[]): PlayerColor {
  const idx = players.indexOf(player);
  return players[(idx + 1) % players.length];
}

// ── Move enumeration ──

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

      const moveInfo: MoveInfo | undefined = player === aiPlayer
        ? { from, to }
        : undefined;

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

// ── Alpha-beta with transposition table ──

function alphaBeta(
  board: Cell[][],
  aiPlayer: PlayerColor,
  currentPlayer: PlayerColor,
  players: PlayerColor[],
  config: AIConfig,
  depthRemaining: number,
  alpha: number,
  beta: number,
  pruneWidth: number,
  deadline: number,
  tt: Map<string, TTEntry>,
): number {
  if (Date.now() > deadline) throw new TimeoutError();

  if (depthRemaining === 0) {
    return evaluateBoard(board, aiPlayer, players, config.weights).total;
  }

  const hash = boardHash(board, currentPlayer);

  // Transposition table lookup
  const cached = tt.get(hash);
  if (cached && cached.depth >= depthRemaining) {
    if (cached.flag === TTFlag.EXACT) return cached.score;
    if (cached.flag === TTFlag.LOWER && cached.score >= beta) return cached.score;
    if (cached.flag === TTFlag.UPPER && cached.score <= alpha) return cached.score;
  }

  const candidates = enumerateAndScore(board, currentPlayer, aiPlayer, players, config, deadline);
  if (candidates.length === 0) {
    return evaluateBoard(board, aiPlayer, players, config.weights).total;
  }

  const isMaximizing = currentPlayer === aiPlayer;
  const nextPlayer = getNextPlayer(currentPlayer, players);

  // Move ordering: sort by heuristic score so alpha-beta cuts early
  candidates.sort((a, b) => isMaximizing ? b.score - a.score : a.score - b.score);

  // Prune to top candidates
  let selected = candidates;
  if (pruneWidth > 0 && candidates.length > pruneWidth) {
    selected = candidates.slice(0, pruneWidth);
  }

  const origAlpha = alpha;
  let bestScore = isMaximizing ? -Infinity : Infinity;

  for (const candidate of selected) {
    if (Date.now() > deadline) throw new TimeoutError();

    const score = alphaBeta(
      candidate.boardAfter,
      aiPlayer,
      nextPlayer,
      players,
      config,
      depthRemaining - 1,
      alpha,
      beta,
      pruneWidth,
      deadline,
      tt,
    );

    if (isMaximizing) {
      if (score > bestScore) bestScore = score;
      if (score > alpha) alpha = score;
    } else {
      if (score < bestScore) bestScore = score;
      if (score < beta) beta = score;
    }

    // Alpha-beta cutoff
    if (alpha >= beta) break;
  }

  // Store in transposition table
  let flag: TTFlag;
  if (isMaximizing) {
    if (bestScore <= origAlpha) flag = TTFlag.UPPER;
    else if (bestScore >= beta) flag = TTFlag.LOWER;
    else flag = TTFlag.EXACT;
  } else {
    if (bestScore >= beta) flag = TTFlag.LOWER;
    else if (bestScore <= origAlpha) flag = TTFlag.UPPER;
    else flag = TTFlag.EXACT;
  }

  tt.set(hash, { score: bestScore, depth: depthRemaining, flag });

  return bestScore;
}

// ── Public API ──

/**
 * Find the best move using iterative deepening alpha-beta with
 * transposition table and move ordering.
 */
export function findBestAction(
  board: Cell[][],
  aiPlayer: PlayerColor,
  players: PlayerColor[],
  config: AIConfig,
): PlayerAction | null {
  const deadline = Date.now() + config.timeLimitMs;
  const tt = new Map<string, TTEntry>();

  // Depth-1: enumerate and score all candidates
  let candidates: ScoredAction[];
  try {
    candidates = enumerateAndScore(board, aiPlayer, aiPlayer, players, config, deadline);
  } catch (e) {
    if (e instanceof TimeoutError) return null;
    throw e;
  }

  if (candidates.length === 0) return null;

  // Move ordering: best first
  candidates.sort((a, b) => b.score - a.score);

  // Apply noise and select best at depth-1 (baseline)
  let bestCandidates = applyNoiseAndSort(candidates, config);
  let bestAction = pickFromTopN(bestCandidates, config.topNRandomSelection);

  // Iterative deepening: depth 2, 3, ... until time runs out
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

        candidate.score = alphaBeta(
          candidate.boardAfter,
          aiPlayer,
          nextPlayer,
          players,
          config,
          depth - 1,
          -Infinity,
          Infinity,
          pruneWidth,
          deadline,
          tt,
        );
      }

      // Completed this depth — update best result
      // Re-sort candidates by new scores for next iteration's move ordering
      topCandidates.sort((a, b) => b.score - a.score);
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

/**
 * Find the best move using neural policy to select candidates,
 * then deep alpha-beta search with heuristic evaluation.
 * Requires pre-selected candidate actions (from neural policy).
 */
export function findBestActionFromCandidates(
  board: Cell[][],
  aiPlayer: PlayerColor,
  players: PlayerColor[],
  config: AIConfig,
  candidateActions: PlayerAction[],
): PlayerAction | null {
  const deadline = Date.now() + config.timeLimitMs;
  const tt = new Map<string, TTEntry>();

  // Score each neural-selected candidate
  const candidates: ScoredAction[] = [];
  for (const action of candidateActions) {
    const boardAfter = cloneBoard(board);
    if (action.from.x !== action.to.x || action.from.y !== action.to.y) {
      boardAfter[action.from.y][action.from.x].stone = null;
      boardAfter[action.to.y][action.to.x].stone = aiPlayer;
    }
    placeWall(boardAfter, action.wall, aiPlayer);

    const score = evaluateBoard(boardAfter, aiPlayer, players, config.weights).total;
    candidates.push({ action, boardAfter, score });
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => b.score - a.score);
  let bestAction = candidates[0].action;

  // Iterative deepening alpha-beta on the neural-selected candidates
  const nextPlayer = getNextPlayer(aiPlayer, players);
  let depth = 2;

  while (Date.now() < deadline) {
    try {
      for (const candidate of candidates) {
        if (Date.now() > deadline) throw new TimeoutError();

        candidate.score = alphaBeta(
          candidate.boardAfter,
          aiPlayer,
          nextPlayer,
          players,
          config,
          depth - 1,
          -Infinity,
          Infinity,
          0, // no pruning at inner nodes — candidates already filtered by neural policy
          deadline,
          tt,
        );
      }

      candidates.sort((a, b) => b.score - a.score);
      bestAction = candidates[0].action;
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
