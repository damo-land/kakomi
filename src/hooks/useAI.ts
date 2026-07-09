import { useEffect, useRef } from 'react';
import { AIDifficulty, GameState, PlayerColor } from '@/lib/types';
import { computeAIMove, computeAIPlacement, computeExpertMove, computeExpertPlacement } from '@/lib/ai';
import { computeAIMoveAsync, computeAIPlacementAsync } from '@/lib/ai/worker-client';

interface UseAIOptions {
  state: GameState;
  onAIMove: (action: ReturnType<typeof computeAIMove>) => void;
  onAIPlace: (pos: ReturnType<typeof computeAIPlacement>) => void;
  /** Called instead of onAIMove when the AI concedes a lost game. */
  onAIResign?: (player: PlayerColor) => void;
}

// AI resigns after this many consecutive turns with root value below threshold
const RESIGN_VALUE_THRESHOLD = -0.9;
const RESIGN_CONSECUTIVE_TURNS = 3;

export function useAI({ state, onAIMove, onAIPlace, onAIResign }: UseAIOptions) {
  const pendingRef = useRef(false);
  // Consecutive hopeless-value counter per AI player (expert only)
  const lowValueTurnsRef = useRef<Partial<Record<PlayerColor, number>>>({});
  const prevHistoryLenRef = useRef(0);

  // The resign counter tracks the game as it stands: any rewind (undo) or
  // reset (new game shrinks history to zero) invalidates the streak.
  useEffect(() => {
    if (state.history.length < prevHistoryLenRef.current) {
      lowValueTurnsRef.current = {};
    }
    prevHistoryLenRef.current = state.history.length;
  }, [state.history.length]);

  const aiDifficulty = state.aiConfig[state.currentPlayer] as AIDifficulty | undefined;
  const isAITurn = aiDifficulty !== undefined;

  useEffect(() => {
    if (!isAITurn) {
      pendingRef.current = false;
      return;
    }

    if (state.phase === 'finished') return;
    if (pendingRef.current) return;

    if (state.phase === 'selecting') {
      pendingRef.current = true;
      let cancelled = false;
      const aiPlayer = state.currentPlayer;

      if (aiDifficulty === 'expert') {
        // Expert: server-side neural inference; heuristic search (in the
        // worker) as the fallback so a failed request never blocks the UI.
        const delay = 500 + Math.random() * 300;
        const timer = setTimeout(() => {
          computeExpertMove(
            state.board,
            aiPlayer,
            state.players,
            state.handicaps,
          ).then(async ({ action, value }) => {
            if (cancelled) return;

            if (action) {
              // Resign when the search says the game is lost for several
              // consecutive turns (only in local games — online games have
              // no AI seats).
              if (value !== null && value < RESIGN_VALUE_THRESHOLD) {
                const low = (lowValueTurnsRef.current[aiPlayer] ?? 0) + 1;
                lowValueTurnsRef.current[aiPlayer] = low;
                if (low >= RESIGN_CONSECUTIVE_TURNS && onAIResign && state.mode === 'local') {
                  onAIResign(aiPlayer);
                  pendingRef.current = false;
                  return;
                }
              } else {
                lowValueTurnsRef.current[aiPlayer] = 0;
              }
              onAIMove(action);
              pendingRef.current = false;
            } else {
              // Neural net returned null — fall back to advanced
              const fallback = await computeAIMoveAsync(state.board, aiPlayer, state.players, 'advanced');
              if (cancelled) return;
              onAIMove(fallback);
              pendingRef.current = false;
            }
          }).catch(async (err) => {
            console.error('Expert AI failed, falling back to advanced:', err);
            if (cancelled) return;
            const fallback = await computeAIMoveAsync(state.board, aiPlayer, state.players, 'advanced');
            if (cancelled) return;
            onAIMove(fallback);
            pendingRef.current = false;
          });
        }, delay);
        return () => {
          clearTimeout(timer);
          cancelled = true;
          pendingRef.current = false;
        };
      }

      // Non-expert: heuristic search in the worker (main thread stays free)
      const delay = 500 + Math.random() * 300;
      const timer = setTimeout(() => {
        computeAIMoveAsync(state.board, aiPlayer, state.players, aiDifficulty!).then(action => {
          if (cancelled) return;
          onAIMove(action);
          pendingRef.current = false;
        });
      }, delay);
      return () => {
        clearTimeout(timer);
        cancelled = true;
        pendingRef.current = false;
      };
    }

    if (state.phase === 'placing') {
      pendingRef.current = true;
      let cancelled = false;
      const aiPlayer = state.currentPlayer;

      if (aiDifficulty === 'expert') {
        // Expert placement: neural placement head when enabled
        // (falls back to the worker heuristic on any failure)
        const delay = 300 + Math.random() * 200;
        const timer = setTimeout(() => {
          computeExpertPlacement(
            state.board,
            aiPlayer,
            state.players,
          ).then(pos => {
            if (cancelled) return;
            onAIPlace(pos);
            pendingRef.current = false;
          }).catch(async () => {
            if (cancelled) return;
            const fallback = await computeAIPlacementAsync(state.board, aiPlayer, state.players);
            if (cancelled) return;
            onAIPlace(fallback);
            pendingRef.current = false;
          });
        }, delay);
        return () => {
          clearTimeout(timer);
          cancelled = true;
          pendingRef.current = false;
        };
      }

      const delay = 300 + Math.random() * 200;
      const timer = setTimeout(() => {
        computeAIPlacementAsync(state.board, aiPlayer, state.players).then(pos => {
          if (cancelled) return;
          onAIPlace(pos);
          pendingRef.current = false;
        });
      }, delay);
      return () => {
        clearTimeout(timer);
        cancelled = true;
        pendingRef.current = false;
      };
    }
  }, [state.phase, state.currentPlayer, isAITurn, state.board, state.players, state.handicaps, state.mode, aiDifficulty, onAIMove, onAIPlace, onAIResign]);

  return { isAIThinking: isAITurn && (state.phase === 'selecting' || state.phase === 'placing') };
}
