'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useGameStoreLocal, type GameStoreReturn } from './gameStore';
import { clearLocalGame, loadLocalGame, saveLocalGame } from './localGamePersistence';
import { useAuth } from '@/contexts/AuthContext';
import { recordLocalGame, useLocalGameRecorder, type RatingChange } from '@/hooks/useLocalGameRecorder';
import { hasClaim, takeClaim } from './pendingClaim';
import { trackEvent } from '@/lib/clarity';
import type { AIDifficulty, GameState, Phase } from '@/lib/types';

export type LocalGameValue = GameStoreReturn & {
  /** Rating change from the last recorded local game (signed in, vs one bot). */
  ratingChange: RatingChange | null;
  /** Not finished, and at least one placement or move has been made. */
  inProgress: boolean;
  /** A match exists and nobody has placed or moved yet: its settings can
   *  still change freely (the bot level, from the board screen). */
  fresh: boolean;
  /** The single bot's level if exactly one seat is a bot, else null. */
  botLevel: AIDifficulty | null;
  /** The attempt to load a saved match has finished (always false during SSR). */
  ready: boolean;
  /** A match exists: one was started this session (newGame / reset) or a saved
   *  one was loaded. Stays true once the match finishes, so the result remains
   *  visible on /play/local until the next match starts. */
  hasMatch: boolean;
};

const LocalGameContext = createContext<LocalGameValue | null>(null);

const SAVE_DEBOUNCE_MS = 300;

/**
 * The local (offline) match, held above the router so it survives tab
 * switches, and saved to localStorage so it survives restarts. Mounted once at
 * each app root. Online matches keep their own GameStoreProvider and are never
 * saved.
 *
 * The recorder and the game_complete event live here rather than in Game, so
 * leaving and coming back to the board (a Game remount) never records or
 * tracks a match twice. The bot, the clock and the analysis stay in Game, so
 * they pause while the board isn't on screen.
 */
export function LocalGameProvider({ children }: { children: ReactNode }) {
  const store = useGameStoreLocal();
  const { state, dispatch } = store;
  const { user, profile, needsOnboarding, loading: authLoading } = useAuth();
  const userId = user?.id ?? null;

  const [ready, setReady] = useState(false);
  const [hasMatch, setHasMatch] = useState(false);
  // Bumped on every new match or restart, so two fresh starts in a row (no move
  // yet, identical move fields) still produce a different save key.
  const [matchSeq, setMatchSeq] = useState(0);
  // Who the match belongs to: the signed-in user id when it started, or null
  // if it started signed out. Only the owner's games are recorded, so a match
  // never counts for an account that didn't play it. Mirrored in a ref for the
  // save paths, which run outside render.
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const ownerRef = useRef<string | null>(null);
  useEffect(() => {
    ownerRef.current = ownerId;
  }, [ownerId]);
  // The play screen is the launch screen, so a match can start before auth has
  // resolved (user is null while loading). Its owner is settled once loading
  // ends, instead of being stamped null and never recorded.
  const ownerPendingRef = useRef(false);
  useEffect(() => {
    if (authLoading || !ownerPendingRef.current) return;
    ownerPendingRef.current = false;
    ownerRef.current = userId;
    queueMicrotask(() => setOwnerId(userId));
  }, [authLoading, userId]);

  // Load once, after mount. Never in a lazy initialiser: the Next root renders
  // on the server too, and a client-only initial state would not match.
  useEffect(() => {
    const saved = loadLocalGame();
    if (saved) {
      dispatch({ type: 'HYDRATE', state: saved.state });
      ownerRef.current = saved.owner;
    }
    // Deferred like the other post-mount state updates in this codebase; the
    // HYDRATE above lands first, so the save effect never sees default state
    // with ready = true.
    queueMicrotask(() => {
      if (saved) {
        setHasMatch(true);
        setOwnerId(saved.owner);
      }
      setReady(true);
    });
  }, [dispatch]);

  // Save on change, debounced. Only once the load attempt is done and a match
  // exists, so the default state never overwrites a saved game. A finished
  // match is removed rather than saved: it is never restored.
  // Keyed on what the player did, not on the clock: TICK_TIMER changes state
  // every second, and saving on it would rewrite the whole game (history
  // included) to localStorage once a second. The restored clock is the one
  // from the last real change, which is fine for a resumed match.
  const pendingRef = useRef<GameState | null>(null);
  const latestRef = useRef(state);
  useEffect(() => {
    latestRef.current = state;
  }, [state]);
  const saveKey = [
    matchSeq,
    ownerId ?? '-',
    state.mode,
    state.phase,
    state.currentPlayer,
    state.stonesPlaced,
    state.history.length,
    state.future.length,
    state.moveLog.length,
    state.selectedPiece ? `${state.selectedPiece.x},${state.selectedPiece.y}` : '-',
    state.movedTo ? `${state.movedTo.x},${state.movedTo.y}` : '-',
  ].join('|');
  useEffect(() => {
    const current = latestRef.current;
    if (!ready || !hasMatch || current.mode !== 'local') return;
    if (current.phase === 'finished') {
      pendingRef.current = null;
      clearLocalGame();
      return;
    }
    pendingRef.current = current;
    const timer = setTimeout(() => {
      pendingRef.current = null;
      saveLocalGame(latestRef.current, ownerRef.current);
    }, SAVE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [ready, hasMatch, saveKey]);

  // Flush a pending save when the page goes away (reload, app killed).
  useEffect(() => {
    const flush = () => {
      if (pendingRef.current) {
        saveLocalGame(pendingRef.current, ownerRef.current);
        pendingRef.current = null;
      }
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, []);

  // A different account signed in on this device while someone else's match
  // is held: drop it, so it can't be resumed or finished under their name.
  // Waits for auth to load (user is null while loading). Signing out alone
  // keeps the match; it just isn't recorded until the owner is back.
  useEffect(() => {
    if (!ready || authLoading || !hasMatch) return;
    if (ownerId && userId && userId !== ownerId) {
      pendingRef.current = null;
      clearLocalGame();
      queueMicrotask(() => {
        setHasMatch(false);
        setOwnerId(null);
      });
    }
  }, [ready, authLoading, hasMatch, ownerId, userId]);

  // Record finished games once per game (the provider never remounts), and
  // only for the account that started the match.
  const recordFor = ownerId && userId === ownerId ? userId : undefined;
  const { ratingChange: recordedChange } = useLocalGameRecorder(state, recordFor);

  // A match finished signed out counts once its player creates an account
  // from the game-over prompt (see pendingClaim: new accounts only). Waits for
  // a profile, since a game row needs one. If that match is still on screen,
  // its rating change shows there.
  const [claimedChange, setClaimedChange] = useState<RatingChange | null>(null);
  useEffect(() => {
    if (!user || authLoading || needsOnboarding || !profile || !hasClaim()) return;
    const claimed = takeClaim(user.created_at);
    if (!claimed) return;
    const userIdNow = user.id;
    recordLocalGame(claimed, userIdNow)
      .then(change => {
        const onScreen = latestRef.current;
        const sameMatch = onScreen.phase === 'finished' && ownerRef.current === null
          && onScreen.winner === claimed.winner && onScreen.moveLog.length === claimed.moveLog.length;
        if (change && sameMatch) setClaimedChange(change);
      })
      .catch(err => console.error('[claim] Recording failed:', err));
  }, [user, authLoading, needsOnboarding, profile]);
  const ratingChange = recordedChange ?? claimedChange;

  // game_complete fires on the transition into 'finished', once per game.
  const prevPhaseRef = useRef<Phase>(state.phase);
  useEffect(() => {
    if (state.phase === 'finished' && prevPhaseRef.current !== 'finished') {
      trackEvent('game_complete');
    }
    prevPhaseRef.current = state.phase;
  }, [state.phase]);

  const { newGame: storeNewGame, reset: storeReset } = store;
  const claimOwner = useCallback(() => {
    ownerPendingRef.current = authLoading;
    const owner = authLoading ? null : userId;
    ownerRef.current = owner;
    setOwnerId(owner);
  }, [authLoading, userId]);
  // A match starts for real at its first move: that's when it gets its owner
  // (whoever is signed in by then: the board opens with a match already set
  // up, often before someone signs in) and when game_start_local fires, so
  // landing on the board or changing the bot level doesn't count as a start.
  const unplayedRef = useRef(false);
  const newGame = useCallback<GameStoreReturn['newGame']>((...args) => {
    setHasMatch(true);
    setMatchSeq(n => n + 1);
    setClaimedChange(null);
    claimOwner();
    unplayedRef.current = true;
    storeNewGame(...args);
  }, [storeNewGame, claimOwner]);
  const reset = useCallback(() => {
    setHasMatch(true);
    setMatchSeq(n => n + 1);
    setClaimedChange(null);
    claimOwner();
    unplayedRef.current = true;
    storeReset();
  }, [storeReset, claimOwner]);
  const historyLength = state.history.length;
  useEffect(() => {
    if (historyLength === 0 || !unplayedRef.current) return;
    unplayedRef.current = false;
    queueMicrotask(() => {
      claimOwner();
      trackEvent('game_start_local');
    });
  }, [historyLength, claimOwner]);

  const inProgress =
    hasMatch && state.phase !== 'finished' && (state.history.length > 0 || state.moveLog.length > 0);
  const fresh = hasMatch && state.phase === 'placing' && state.history.length === 0 && state.moveLog.length === 0;

  const bots = Object.values(state.aiConfig).filter((v): v is AIDifficulty => v !== undefined);
  const botLevel = bots.length === 1 ? bots[0] : null;

  const value = useMemo<LocalGameValue>(
    () => ({ ...store, newGame, reset, ratingChange, inProgress, fresh, botLevel, ready, hasMatch }),
    [store, newGame, reset, ratingChange, inProgress, fresh, botLevel, ready, hasMatch],
  );

  return <LocalGameContext.Provider value={value}>{children}</LocalGameContext.Provider>;
}

export function useLocalGame(): LocalGameValue {
  const ctx = useContext(LocalGameContext);
  if (!ctx) throw new Error('useLocalGame must be used within a LocalGameProvider');
  return ctx;
}
