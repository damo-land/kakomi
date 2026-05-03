import { useEffect, useRef } from 'react';
import { AIDifficulty, GameState, PlayerColor } from '@/lib/types';
import { computeAIMove, computeAIPlacement, computeExpertMove } from '@/lib/ai';

interface UseAIOptions {
  state: GameState;
  onAIMove: (action: ReturnType<typeof computeAIMove>) => void;
  onAIPlace: (pos: ReturnType<typeof computeAIPlacement>) => void;
}

export function useAI({ state, onAIMove, onAIPlace }: UseAIOptions) {
  const pendingRef = useRef(false);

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

      if (aiDifficulty === 'expert') {
        // Expert uses async neural network inference
        let cancelled = false;
        const delay = 500 + Math.random() * 300;
        const timer = setTimeout(() => {
          computeExpertMove(
            state.board,
            state.currentPlayer,
            state.players,
          ).then(action => {
            if (!cancelled) {
              if (action) {
                onAIMove(action);
              } else {
                // Neural net returned null — fall back to advanced
                onAIMove(computeAIMove(state.board, state.currentPlayer, state.players, 'advanced'));
              }
              pendingRef.current = false;
            }
          }).catch((err) => {
            console.error('Expert AI failed, falling back to advanced:', err);
            // Fall back to advanced if neural net fails
            if (!cancelled) {
              const action = computeAIMove(
                state.board,
                state.currentPlayer,
                state.players,
                'advanced',
              );
              onAIMove(action);
              pendingRef.current = false;
            }
          });
        }, delay);
        return () => {
          clearTimeout(timer);
          cancelled = true;
          pendingRef.current = false;
        };
      }

      // Non-expert: synchronous
      const delay = 500 + Math.random() * 300;
      const timer = setTimeout(() => {
        const action = computeAIMove(
          state.board,
          state.currentPlayer,
          state.players,
          aiDifficulty!,
        );
        onAIMove(action);
        pendingRef.current = false;
      }, delay);
      return () => {
        clearTimeout(timer);
        pendingRef.current = false;
      };
    }

    if (state.phase === 'placing') {
      pendingRef.current = true;
      const delay = 300 + Math.random() * 200;
      const timer = setTimeout(() => {
        const pos = computeAIPlacement(
          state.board,
          state.currentPlayer,
          state.players,
        );
        onAIPlace(pos);
        pendingRef.current = false;
      }, delay);
      return () => {
        clearTimeout(timer);
        pendingRef.current = false;
      };
    }
  }, [state.phase, state.currentPlayer, isAITurn, state.board, state.players, aiDifficulty, onAIMove, onAIPlace]);

  return { isAIThinking: isAITurn && (state.phase === 'selecting' || state.phase === 'placing') };
}
