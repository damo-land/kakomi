'use client';

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import { apiFetch } from '@/lib/api';
import type { GameState } from '@/lib/types';
import type { SerializedMove } from '@/lib/supabase/types';

/**
 * Records game moves and final state to Supabase for online games.
 * Only active when game has a gameId (online mode).
 */
export function useGameRecorder(state: GameState) {
  const supabase = useMemo(() => createClient(), []);
  const lastMoveCount = useRef(0);
  const hasFinalized = useRef(false);

  // Reset refs on new game
  useEffect(() => {
    lastMoveCount.current = 0;
    hasFinalized.current = false;
  }, [state.gameId]);

  // Update game status to active when game starts
  useEffect(() => {
    if (!state.gameId || state.mode !== 'online') return;
    if (state.phase === 'selecting' && lastMoveCount.current === 0) {
      supabase
        .from('games')
        .update({ status: 'active' })
        .eq('id', state.gameId)
        // Only start a waiting game. A match rebuilt from its stored moves
        // (a returning player) must never reopen one that already finished.
        .eq('status', 'waiting')
        .then();
    }
  }, [state.gameId, state.mode, state.phase, supabase]);

  // Record game completion
  useEffect(() => {
    if (!state.gameId || state.mode !== 'online') return;
    if (state.phase !== 'finished' || hasFinalized.current) return;
    hasFinalized.current = true;

    const finalScores: Record<string, number> = {};
    for (const p of state.players) {
      finalScores[p] = state.scores[p] ?? 0;
    }

    supabase
      .from('games')
      .update({
        status: 'completed',
        winner: state.winner,
        final_scores: finalScores,
        completed_at: new Date().toISOString(),
      })
      .eq('id', state.gameId)
      .eq('status', 'active') // only the first client to finish writes the authoritative winner
      .then(() => {
        // Trigger rating update
        apiFetch('/api/games/complete', {
          method: 'POST',
          body: JSON.stringify({ gameId: state.gameId }),
        });
      });
  }, [state.gameId, state.mode, state.phase, state.winner, state.scores, state.players, supabase]);

  const recordMove = useCallback(async (move: SerializedMove) => {
    if (!state.gameId) return;
    lastMoveCount.current++;

    // Use Postgres jsonb append
    await supabase.rpc('append_game_move', {
      game_id: state.gameId,
      move_data: move,
    });
  }, [state.gameId, supabase]);

  return { recordMove };
}
