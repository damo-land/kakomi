import type { GameState } from '@/lib/types';
import { isRecordableLocalGame } from '@/hooks/useLocalGameRecorder';
import { replacer, reviver } from './localGamePersistence';

/**
 * A match finished while signed out, kept so it can count once the player
 * creates an account from the game-over prompt (DESIGN/decision 28 Nov 2026).
 * Only a NEW account claims it: one created after the match was stashed.
 * Signing in to an existing account doesn't, so an established rating can't
 * be padded by playing signed out and only signing in after wins.
 *
 * Stored in localStorage because creating an account can leave the page
 * (Google sign-in, email confirmation, onboarding). Same browser only.
 */
const KEY = 'kakomi.pendingClaim.v1';
/** How long a stashed match stays claimable (email confirmation can take a while). */
const CLAIM_TTL_MS = 24 * 60 * 60 * 1000;
/** Server and device clocks differ; allow this much when comparing them. */
const CLOCK_SKEW_MS = 5 * 60 * 1000;

interface Stash {
  v: 1;
  at: number;
  state: unknown;
}

/** Keep the finished match on screen, for a claim after sign-up. */
export function stashClaim(state: GameState): void {
  if (!isRecordableLocalGame(state)) return;
  try {
    const stash: Stash = { v: 1, at: Date.now(), state };
    localStorage.setItem(KEY, JSON.stringify(stash, replacer));
  } catch {
    // storage blocked: nothing to claim later
  }
}

/**
 * The stashed match if `accountCreatedAt` (the user's created_at) shows the
 * account was made after the stash and the stash is still fresh. The stash is
 * removed either way, so a match is claimed at most once.
 */
export function takeClaim(accountCreatedAt: string | undefined): GameState | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
    if (raw) localStorage.removeItem(KEY);
  } catch {
    return null;
  }
  if (!raw || !accountCreatedAt) return null;
  try {
    const stash = JSON.parse(raw, reviver) as Stash;
    if (stash.v !== 1) return null;
    const now = Date.now();
    if (now - stash.at > CLAIM_TTL_MS) return null;
    const created = Date.parse(accountCreatedAt);
    if (!Number.isFinite(created) || created < stash.at - CLOCK_SKEW_MS) return null; // existing account
    const state = stash.state as GameState;
    return isRecordableLocalGame(state) ? state : null;
  } catch {
    return null;
  }
}

/** Whether a claim is waiting (without consuming it). */
export function hasClaim(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}
