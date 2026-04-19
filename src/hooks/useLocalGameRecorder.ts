'use client';

import { useEffect, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { GameState } from '@/lib/types';

/**
 * Records completed local games (vs AI) to Supabase when the user is signed in.
 * Only records 2-player games where exactly one player is human.
 */
export function useLocalGameRecorder(state: GameState, userId: string | undefined) {
  const hasRecorded = useRef(false);
  const prevPhase = useRef(state.phase);

  // Reset when a new game starts (phase transitions away from 'finished')
  useEffect(() => {
    if (prevPhase.current === 'finished' && state.phase !== 'finished') {
      hasRecorded.current = false;
    }
    prevPhase.current = state.phase;
  }, [state.phase]);

  useEffect(() => {
    if (!userId) return;
    if (state.mode !== 'local') return;
    if (state.phase !== 'finished') return;
    if (hasRecorded.current) return;
    if (state.players.length !== 2) return;

    // Only record if exactly one player is human (the signed-in user)
    const humanPlayers = state.players.filter(p => state.aiConfig[p] === undefined);
    if (humanPlayers.length !== 1) return;

    hasRecorded.current = true;

    const humanColor = humanPlayers[0];
    const playerR = humanColor === 'R' ? userId : null;
    const playerB = humanColor === 'B' ? userId : null;

    const finalScores: Record<string, number> = {};
    for (const p of state.players) {
      finalScores[p] = state.scores[p] ?? 0;
    }

    const supabase = createClient();
    supabase
      .from('games')
      .insert({
        board_size: state.boardSize,
        player_count: 2,
        status: 'completed',
        winner: state.winner,
        player_r: playerR,
        player_b: playerB,
        handicaps: state.handicaps,
        time_limit: state.turnTimeLimit,
        final_scores: finalScores,
        moves: [],
        rated: false,
        completed_at: new Date().toISOString(),
      })
      .then(({ error }: { error: unknown }) => {
        if (error) console.error('Failed to record local game:', error);
      });
  }, [userId, state.mode, state.phase, state.winner, state.scores, state.players, state.boardSize, state.handicaps, state.turnTimeLimit, state.aiConfig]);
}
