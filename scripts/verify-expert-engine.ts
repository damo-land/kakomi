/**
 * End-to-end check of the expert engine (src/lib/ai/expert-engine.ts):
 * plays a full AI-vs-AI game with the real ONNX model and the app's rules,
 * asserting every move is legal, placements land on empty cells, values stay
 * in [-1, 1], and the game reaches a proper end with a winner.
 *
 * Run: npx tsx scripts/verify-expert-engine.ts [numSims]
 */

import { PlayerColor } from '../src/lib/types';
import { createEmptyBoard, getInitialPlacements, placingOrder, getPlayerStones, cloneBoard } from '../src/utils/board';
import { getLegalMoves } from '../src/utils/move';
import { getLegalWallActions, placeWall } from '../src/utils/wall';
import { checkGameEnd, determineWinner, playerHasActions } from '../src/utils/game';
import { mctsMove, netPlacement } from '../src/lib/ai/expert-engine';

const PLAYERS: PlayerColor[] = ['R', 'B'];
const NUM_SIMS = parseInt(process.argv[2] ?? '200', 10);

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`);
  process.exit(1);
}

async function main() {
  const board = createEmptyBoard(7);
  const initial = getInitialPlacements(7, PLAYERS);
  for (const p of PLAYERS) {
    for (const pos of initial[p]!) board[pos.y][pos.x].stone = p;
  }

  // ---- placement phase (net placement head) ----
  const order = placingOrder(PLAYERS, 7);
  for (const p of order) {
    const opponent = p === 'R' ? 'B' : 'R';
    const { place, value } = await netPlacement(board, p, opponent, PLAYERS);
    if (board[place.y][place.x].stone !== null) fail(`placement on occupied cell ${JSON.stringify(place)}`);
    if (!(value >= -1.01 && value <= 1.01)) fail(`placement value out of range: ${value}`);
    board[place.y][place.x].stone = p;
    console.log(`place ${p} -> (${place.y},${place.x})  v=${value.toFixed(3)}`);
  }

  // ---- movement phase ----
  let mover: PlayerColor = 'B'; // player after last placer (R)
  let moves = 0;
  const t0 = Date.now();

  while (moves < 150) {
    if (checkGameEnd(board, PLAYERS)) break;

    const opponent = mover === 'R' ? 'B' : 'R';
    const result = await mctsMove(board, mover, opponent, PLAYERS, {}, NUM_SIMS);
    if (!result) fail(`mctsMove returned null at move ${moves}`);
    const { action, value } = result;
    if (!(value >= -1.01 && value <= 1.01)) fail(`value out of range: ${value}`);

    // Validate legality with the app's own rules
    const stones = getPlayerStones(board, mover);
    if (!stones.some(s => s.x === action.from.x && s.y === action.from.y)) {
      fail(`move from non-own cell ${JSON.stringify(action.from)}`);
    }
    const legal = getLegalMoves(board, action.from);
    if (!legal.some(m => m.x === action.to.x && m.y === action.to.y)) {
      fail(`illegal destination ${JSON.stringify(action)}`);
    }
    const sim = cloneBoard(board);
    if (action.from.x !== action.to.x || action.from.y !== action.to.y) {
      sim[action.from.y][action.from.x].stone = null;
      sim[action.to.y][action.to.x].stone = mover;
    }
    const walls = getLegalWallActions(sim, action.to);
    if (!walls.some(w => w.side === action.wall.side && w.pos.x === action.wall.pos.x && w.pos.y === action.wall.pos.y)) {
      fail(`illegal wall ${JSON.stringify(action.wall)}`);
    }

    // Apply
    if (action.from.x !== action.to.x || action.from.y !== action.to.y) {
      board[action.from.y][action.from.x].stone = null;
      board[action.to.y][action.to.x].stone = mover;
    }
    placeWall(board, action.wall, mover);
    moves++;

    if (moves % 10 === 0) console.log(`move ${moves}: ${mover} v=${value.toFixed(3)}`);

    // advanceTurn sequencing
    if (checkGameEnd(board, PLAYERS)) break;
    let next: PlayerColor = opponent;
    let checked = 0;
    while (!playerHasActions(board, next) && checked < 2) {
      next = next === 'R' ? 'B' : 'R';
      checked++;
    }
    if (checked >= 2) break;
    mover = next;
  }

  if (moves >= 150) fail('game did not end within 150 moves');
  const winner = determineWinner(board, PLAYERS, {});
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`OK: game ended after ${moves} moves, winner=${winner}, ${secs}s at ${NUM_SIMS} sims/move`);
}

main().catch(err => fail(String(err?.stack ?? err)));
