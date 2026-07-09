/**
 * Micro-benchmark for the expert engine: raw ONNX predict latency vs
 * rules overhead (valid mask + checkGameEnd) on a midgame position.
 *
 * Run: npx tsx scripts/bench-expert.ts
 */

import { PlayerColor } from '../src/lib/types';
import { createEmptyBoard, getInitialPlacements, cloneBoard } from '../src/utils/board';
import { getLegalMoves } from '../src/utils/move';
import { getLegalWallActions } from '../src/utils/wall';
import { checkGameEnd } from '../src/utils/game';
import { boardToTensor, getValidActionMask } from '../src/lib/ai/neural';

const PLAYERS: PlayerColor[] = ['R', 'B'];

async function main() {
  const board = createEmptyBoard(7);
  const initial = getInitialPlacements(7, PLAYERS);
  for (const p of PLAYERS) for (const pos of initial[p]!) board[pos.y][pos.x].stone = p;
  board[2][2].stone = 'R';
  board[4][4].stone = 'R';
  board[2][4].stone = 'B';
  board[4][2].stone = 'B';
  // a few walls for realism
  board[3][3].wallTop = 'R';
  board[3][3].wallLeft = 'B';
  board[1][2].wallTop = 'B';

  const ort = await import('onnxruntime-node');
  const path = await import('path');
  const session = await ort.InferenceSession.create(
    path.join(process.cwd(), 'public', 'wallgo_7x7.onnx'));

  const N = 50;

  let t = performance.now();
  for (let i = 0; i < N; i++) {
    const tensor = boardToTensor(board, 'R', 'B', PLAYERS);
    const input = new ort.Tensor('float32', tensor, [1, 17, 7, 7]);
    await session.run({ board: input });
  }
  console.log(`predict:       ${((performance.now() - t) / N).toFixed(1)} ms`);

  t = performance.now();
  for (let i = 0; i < N; i++) {
    getValidActionMask(board, 'R', getLegalMoves, getLegalWallActions, cloneBoard);
  }
  console.log(`validMask:     ${((performance.now() - t) / N).toFixed(1)} ms`);

  t = performance.now();
  for (let i = 0; i < N; i++) {
    checkGameEnd(board, PLAYERS);
  }
  console.log(`checkGameEnd:  ${((performance.now() - t) / N).toFixed(1)} ms`);
}

main();
