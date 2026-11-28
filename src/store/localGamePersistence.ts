import type { GameState } from '@/lib/types';

/** localStorage key for the in-progress local match. Bump the suffix and
 *  SAVE_VERSION together if the GameState shape changes incompatibly. */
export const LOCAL_GAME_KEY = 'kakomi.localGame.v1';
const SAVE_VERSION = 1;

interface SavedGame {
  v: number;
  state: unknown;
  /** Signed-in user id when the match started, or null (signed out). Only
   *  that user's games are recorded. Missing in older saves: read as null. */
  owner?: string | null;
}

export interface LoadedGame {
  state: GameState;
  owner: string | null;
}

// GameState holds Sets (territories, neutralLocked). JSON drops them to {},
// so tag every Set on the way out and rebuild it on the way back in. The tag
// is generic, so any Set added to the state or its snapshots later survives too.
export function replacer(_key: string, value: unknown) {
  return value instanceof Set ? { __set: [...value] } : value;
}

export function reviver(_key: string, value: unknown) {
  if (value && typeof value === 'object' && '__set' in value && Array.isArray((value as { __set: unknown }).__set)) {
    return new Set((value as { __set: unknown[] }).__set);
  }
  return value;
}

/** Write the match. Quota or privacy-mode failures are ignored: persistence is
 *  a convenience, the live match keeps running in memory. */
export function saveLocalGame(state: GameState, owner: string | null): void {
  try {
    const saved: SavedGame = { v: SAVE_VERSION, state, owner };
    localStorage.setItem(LOCAL_GAME_KEY, JSON.stringify(saved, replacer));
  } catch {
    // ignore
  }
}

export function clearLocalGame(): void {
  try {
    localStorage.removeItem(LOCAL_GAME_KEY);
  } catch {
    // ignore
  }
}

/** The saved match, or null when there is none, the version differs, it is
 *  finished or online, or it doesn't look like a GameState. */
export function loadLocalGame(): LoadedGame | null {
  let raw: string | null;
  try {
    raw = localStorage.getItem(LOCAL_GAME_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw, reviver) as SavedGame;
    if (!saved || saved.v !== SAVE_VERSION) return null;
    const state = saved.state as GameState | null;
    if (!state || typeof state !== 'object') return null;
    if (state.mode !== 'local' || state.phase === 'finished') return null;
    if (!Array.isArray(state.board) || state.board.length !== state.boardSize) return null;
    if (!Array.isArray(state.players) || !Array.isArray(state.history) || !Array.isArray(state.moveLog)) return null;
    if (!(state.neutralLocked instanceof Set)) return null;
    return { state, owner: typeof saved.owner === 'string' ? saved.owner : null };
  } catch {
    return null;
  }
}
