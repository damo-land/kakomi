/**
 * Web Worker running the synchronous heuristic search off the main thread.
 * The beginner/advanced searches run up to several seconds; on the main
 * thread they froze every tap (undo included) until the bot finished.
 * Only pure modules are imported here — no DOM, no network, no ONNX.
 */
import { Cell, PlayerColor } from '@/lib/types';
import { AIDifficulty, DIFFICULTY_CONFIGS } from './types';
import { findBestAction, findBestPlacement } from './search';

export interface SearchWorkerRequest {
  id: number;
  kind: 'move' | 'place';
  board: Cell[][];
  player: PlayerColor;
  players: PlayerColor[];
  difficulty?: AIDifficulty;
}

export interface SearchWorkerResponse {
  id: number;
  result?: unknown;
  error?: string;
}

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<SearchWorkerRequest>) => void) | null;
  postMessage: (msg: SearchWorkerResponse) => void;
};

ctx.onmessage = (e) => {
  const { id, kind, board, player, players, difficulty } = e.data;
  try {
    const result = kind === 'move'
      ? findBestAction(board, player, players, DIFFICULTY_CONFIGS[difficulty ?? 'beginner'])
      : findBestPlacement(board, player, players);
    ctx.postMessage({ id, result });
  } catch (err) {
    ctx.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
