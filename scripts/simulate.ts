/**
 * AI vs AI game simulator with detailed per-turn logging.
 * Run: npx tsx scripts/simulate.ts [--size 7|13] [--difficulty beginner|advanced|expert] [--games N]
 */

import { Cell, PlayerColor, Pos, posKey, PlayerAction, WallSide } from '@/lib/types';
import { createEmptyBoard, cloneBoard, getInitialPlacements, getPlacementConfig, placingOrder, getPlayerStones } from '@/utils/board';
import { computeAIMove, computeAIPlacement } from '@/lib/ai';
import { evaluateBoard, EvalResult, TerritorySnapshot } from '@/lib/ai/evaluate';
import { DIFFICULTY_CONFIGS, AIDifficulty } from '@/lib/ai/types';
import { getTerritoryMap, calculateScores, floodRegions, getTerritoryMapFromRegions } from '@/utils/territory';
import { analyzeRegions, RegionAnalysis, computePlayerRegionalValue } from '@/lib/ai/influence';
import { checkGameEnd, determineWinner, playerHasActions } from '@/utils/game';
import { placeWall, getLegalWallActions } from '@/utils/wall';
import { getLegalMoves } from '@/utils/move';
import * as fs from 'fs';
import * as path from 'path';

// --- CLI args ---
const args = process.argv.slice(2);
function getArg(name: string, fallback: string): string {
  const idx = args.indexOf(`--${name}`);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
}

const boardSize = parseInt(getArg('size', '7'));
const difficulty = getArg('difficulty', 'advanced') as AIDifficulty;
const numGames = parseInt(getArg('games', '1'));
const players: PlayerColor[] = ['R', 'B'];

// --- Board ASCII ---
function boardToAscii(board: Cell[][]): string {
  const size = board.length;
  const lines: string[] = [];

  // Header
  const header = '  ' + Array.from({ length: size }, (_, i) => i.toString()).join(' ');
  lines.push(header);

  for (let y = 0; y < size; y++) {
    let row = y.toString().padStart(2) + ' ';
    for (let x = 0; x < size; x++) {
      const cell = board[y][x];
      if (cell.stone) {
        row += cell.stone;
      } else {
        row += '.';
      }
      // Show vertical wall (right side = wallLeft of next cell)
      if (x < size - 1) {
        const nextCell = board[y][x + 1];
        row += nextCell.wallLeft ? '|' : ' ';
      }
    }
    lines.push(row);

    // Horizontal walls below this row
    if (y < size - 1) {
      let wallRow = '   ';
      for (let x = 0; x < size; x++) {
        const cellBelow = board[y + 1][x];
        wallRow += cellBelow.wallTop ? '-' : ' ';
        if (x < size - 1) wallRow += ' ';
      }
      if (wallRow.trim()) lines.push(wallRow);
    }
  }

  return lines.join('\n');
}

// --- Serialization helpers ---
function serializePos(p: Pos): [number, number] {
  return [p.x, p.y];
}

function serializeAction(a: PlayerAction) {
  return {
    from: serializePos(a.from),
    to: serializePos(a.to),
    wall: { pos: serializePos(a.wall.pos), side: a.wall.side },
  };
}

function serializeEval(e: EvalResult) {
  return {
    territory: round2(e.territory),
    regionalControl: round2(e.regionalControl),
    enclosureBonus: round2(e.enclosureBonus),
    mobility: round2(e.mobility),
    wallQuality: round2(e.wallQuality),
    stoneSpreading: round2(e.stoneSpreading),
    mobilityPenalty: round2(e.mobilityPenalty),
    territoryPreservation: round2(e.territoryPreservation),
    total: round2(e.total),
  };
}

function serializeRegion(r: RegionAnalysis) {
  const control: Record<string, number> = {};
  for (const [p, score] of r.controlScores) {
    control[p] = round2(score);
  }
  return {
    size: r.cells.size,
    perimeterTotal: r.perimeterTotal,
    boardEdges: r.boardEdges,
    control,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// --- Get top candidates by enumerating actions ---
function getTopCandidates(
  board: Cell[][],
  player: PlayerColor,
  config: typeof DIFFICULTY_CONFIGS[AIDifficulty],
  count: number,
): { action: ReturnType<typeof serializeAction>; score: number }[] {
  const stones = getPlayerStones(board, player);
  const scored: { action: PlayerAction; score: number }[] = [];

  for (const from of stones) {
    const moves = getLegalMoves(board, from);
    for (const to of moves) {
      const boardAfterMove = cloneBoard(board);
      if (to.x !== from.x || to.y !== from.y) {
        boardAfterMove[from.y][from.x].stone = null;
        boardAfterMove[to.y][to.x].stone = player;
      }

      const walls = getLegalWallActions(boardAfterMove, to);
      for (const wall of walls) {
        const boardAfterWall = cloneBoard(boardAfterMove);
        placeWall(boardAfterWall, wall, player);

        const territories = getTerritoryMap(boardAfterMove, players);
        const aiTerr = territories[player]?.size ?? 0;
        let oppTerr = 0;
        for (const p of players) {
          if (p !== player) oppTerr += territories[p]?.size ?? 0;
        }
        const snapshot: TerritorySnapshot = { ai: aiTerr, opp: oppTerr };
        const evalResult = evaluateBoard(boardAfterWall, player, players, config.weights, snapshot);

        scored.push({ action: { from, to, wall }, score: evalResult.total });
      }
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, count).map(s => ({
    action: serializeAction(s.action),
    score: round2(s.score),
  }));
}

// --- Run one game ---
function runGame(gameIndex: number): object {
  console.log(`\nGame ${gameIndex + 1} — ${boardSize}x${boardSize}, difficulty: ${difficulty}`);

  const board = createEmptyBoard(boardSize);
  const config = DIFFICULTY_CONFIGS[difficulty];
  const turnLog: object[] = [];

  // --- Placement phase ---
  // Place fixed stones first (2-player only)
  const fixedPlacements = getInitialPlacements(boardSize, players);
  for (const [color, positions] of Object.entries(fixedPlacements)) {
    for (const pos of positions as Pos[]) {
      board[pos.y][pos.x].stone = color as PlayerColor;
    }
  }

  // Free placements
  const order = placingOrder(players, boardSize);
  for (const player of order) {
    const pos = computeAIPlacement(board, player, players);
    if (pos) {
      board[pos.y][pos.x].stone = player;
      console.log(`  Placement: ${player} → (${pos.x},${pos.y})`);
    }
  }

  console.log('\n' + boardToAscii(board));

  // --- Action phase ---
  let turnNumber = 0;
  let currentPlayerIdx = 0;
  let consecutiveSkips = 0;
  const maxTurns = boardSize * boardSize * 4; // safety limit

  while (turnNumber < maxTurns) {
    const currentPlayer = players[currentPlayerIdx];

    // Check game end
    if (checkGameEnd(board, players)) {
      console.log(`  Game ended at turn ${turnNumber}`);
      break;
    }

    // Check if player can act
    if (!playerHasActions(board, currentPlayer)) {
      consecutiveSkips++;
      if (consecutiveSkips >= players.length) {
        console.log(`  All players stuck at turn ${turnNumber}`);
        break;
      }
      currentPlayerIdx = (currentPlayerIdx + 1) % players.length;
      continue;
    }
    consecutiveSkips = 0;

    // Evaluate board BEFORE the move
    const evalBefore = evaluateBoard(board, currentPlayer, players, config.weights);

    // Get scores before
    const territoriesBefore = getTerritoryMap(board, players);
    const scoresBefore = calculateScores(territoriesBefore, players);

    // Compute AI move
    const action = computeAIMove(board, currentPlayer, players, difficulty);
    if (!action) {
      consecutiveSkips++;
      if (consecutiveSkips >= players.length) break;
      currentPlayerIdx = (currentPlayerIdx + 1) % players.length;
      continue;
    }

    // Apply move
    if (action.to.x !== action.from.x || action.to.y !== action.from.y) {
      board[action.from.y][action.from.x].stone = null;
      board[action.to.y][action.to.x].stone = currentPlayer;
    }
    placeWall(board, action.wall, currentPlayer);

    // Evaluate board AFTER the move
    const evalAfter = evaluateBoard(board, currentPlayer, players, config.weights);

    // Get scores after
    const territoriesAfter = getTerritoryMap(board, players);
    const scoresAfter = calculateScores(territoriesAfter, players);

    // Region analysis after move
    const regions = floodRegions(board);
    const regionAnalyses = analyzeRegions(board, players, regions);

    // Get top candidates (expensive but diagnostic)
    const topCandidates = getTopCandidates(board, currentPlayer, config, 5);

    // Build turn entry
    const turnEntry = {
      turn: turnNumber,
      player: currentPlayer,
      action: serializeAction(action),
      evalBefore: serializeEval(evalBefore),
      evalAfter: serializeEval(evalAfter),
      evalDelta: round2(evalAfter.total - evalBefore.total),
      scoresBefore: Object.fromEntries(players.map(p => [p, scoresBefore[p] ?? 0])),
      scoresAfter: Object.fromEntries(players.map(p => [p, scoresAfter[p] ?? 0])),
      topCandidates,
      regions: regionAnalyses.map(serializeRegion),
      board: boardToAscii(board),
    };

    turnLog.push(turnEntry);

    // Brief console output
    const scoreLine = players.map(p => `${p}:${scoresAfter[p] ?? 0}`).join(' ');
    console.log(`  T${turnNumber} ${currentPlayer}: (${action.from.x},${action.from.y})→(${action.to.x},${action.to.y}) wall@(${action.wall.pos.x},${action.wall.pos.y})-${action.wall.side} | ${scoreLine} | eval: ${round2(evalAfter.total)}`);

    turnNumber++;
    currentPlayerIdx = (currentPlayerIdx + 1) % players.length;
  }

  // Final results
  const finalTerritories = getTerritoryMap(board, players);
  const finalScores = calculateScores(finalTerritories, players);
  const winner = determineWinner(board, players);

  console.log(`\n  Final scores: ${players.map(p => `${p}:${finalScores[p] ?? 0}`).join(' ')}`);
  console.log(`  Winner: ${winner}`);
  console.log('\n' + boardToAscii(board));

  return {
    meta: {
      boardSize,
      difficulty,
      players,
      totalTurns: turnNumber,
      winner,
      finalScores: Object.fromEntries(players.map(p => [p, finalScores[p] ?? 0])),
    },
    turns: turnLog,
    finalBoard: boardToAscii(board),
  };
}

// --- Main ---
const outputDir = path.join(__dirname, 'output');
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

for (let i = 0; i < numGames; i++) {
  const gameLog = runGame(i);
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `game_${boardSize}x${boardSize}_${difficulty}_${timestamp}.json`;
  const filepath = path.join(outputDir, filename);
  fs.writeFileSync(filepath, JSON.stringify(gameLog, null, 2));
  console.log(`\n  Log saved: ${filepath}`);
}
