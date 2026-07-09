/**
 * Main-thread client for the heuristic search worker. Falls back to running
 * the search synchronously when Workers are unavailable (SSR, very old
 * WebViews, or a worker bootstrap failure).
 */
import { Cell, PlayerAction, PlayerColor, Pos } from '@/lib/types';
import { AIDifficulty } from './types';
import { computeAIMove, computeAIPlacement } from './index';
import type { SearchWorkerRequest, SearchWorkerResponse } from './search.worker';

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void };

let worker: Worker | null = null;
let workerFailed = false;
let seq = 0;
const pending = new Map<number, Pending>();

function getWorker(): Worker | null {
  if (workerFailed || typeof window === 'undefined' || typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    // type: 'module' is required for Vite (ESM worker in dev) and fine for
    // webpack/turbopack, which rewrite this constructor call at build time.
    worker = new Worker(new URL('./search.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<SearchWorkerResponse>) => {
      const { id, result, error } = e.data;
      const p = pending.get(id);
      if (!p) return;
      pending.delete(id);
      if (error) p.reject(new Error(error));
      else p.resolve(result);
    };
    worker.onerror = () => {
      // Bootstrap or runtime failure: reject in-flight work and stop using
      // the worker for this session; callers fall back to the sync path.
      for (const p of pending.values()) p.reject(new Error('search worker failed'));
      pending.clear();
      worker?.terminate();
      worker = null;
      workerFailed = true;
    };
  } catch {
    worker = null;
    workerFailed = true;
  }
  return worker;
}

function request(msg: Omit<SearchWorkerRequest, 'id'>): Promise<unknown> {
  const w = getWorker();
  if (!w) return Promise.reject(new Error('no worker'));
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ id, ...msg });
  });
}

/** Heuristic move search, off the main thread when possible. */
export async function computeAIMoveAsync(
  board: Cell[][],
  player: PlayerColor,
  players: PlayerColor[],
  difficulty: AIDifficulty,
): Promise<PlayerAction | null> {
  try {
    return await request({ kind: 'move', board, player, players, difficulty }) as PlayerAction | null;
  } catch {
    return computeAIMove(board, player, players, difficulty);
  }
}

/** Heuristic placement search, off the main thread when possible. */
export async function computeAIPlacementAsync(
  board: Cell[][],
  player: PlayerColor,
  players: PlayerColor[],
): Promise<Pos | null> {
  try {
    return await request({ kind: 'place', board, player, players }) as Pos | null;
  } catch {
    return computeAIPlacement(board, player, players);
  }
}
