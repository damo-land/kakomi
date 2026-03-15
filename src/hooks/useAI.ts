import { useEffect, useRef } from 'react';
import { GameState, PlayerColor } from '@/lib/types';
import { computeAIMove, computeAIPlacement, AIDifficulty } from '@/lib/ai';

interface UseAIOptions {
  state: GameState;
  aiPlayers: PlayerColor[];
  aiDifficulty: AIDifficulty;
  onAIMove: (action: ReturnType<typeof computeAIMove>) => void;
  onAIPlace: (pos: ReturnType<typeof computeAIPlacement>) => void;
}

export function useAI({ state, aiPlayers, aiDifficulty, onAIMove, onAIPlace }: UseAIOptions) {
  const pendingRef = useRef(false);

  const isAITurn = aiPlayers.includes(state.currentPlayer);

  useEffect(() => {
    if (!isAITurn) {
      pendingRef.current = false;
      return;
    }

    if (state.phase === 'finished') return;
    if (pendingRef.current) return;

    if (state.phase === 'selecting') {
      pendingRef.current = true;
      const delay = 500 + Math.random() * 300;
      const timer = setTimeout(() => {
        const action = computeAIMove(
          state.board,
          state.currentPlayer,
          state.players,
          aiDifficulty,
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
