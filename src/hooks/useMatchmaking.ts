'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import type { PlayerColor } from '@/lib/types';

interface MatchResult {
  matched: true;
  gameId: string;
  localPlayer: PlayerColor;
}

export type MatchmakingStatus = 'idle' | 'searching' | 'matched' | 'error';

export function useMatchmaking() {
  const [status, setStatus] = useState<MatchmakingStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [matchResult, setMatchResult] = useState<MatchResult | null>(null);
  const router = useRouter();
  const queueIdRef = useRef<string | null>(null);
  const pollingRef = useRef<NodeJS.Timeout | null>(null);

  const cleanup = useCallback(() => {
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
  }, []);

  const findMatch = useCallback(async (boardSize: number) => {
    setStatus('searching');
    setError(null);

    try {
      const res = await fetch('/api/matchmaking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ board_size: boardSize }),
      });

      const data = await res.json();

      if (data.matched) {
        setStatus('matched');
        setMatchResult(data);
        router.push(`/play/${data.gameId}`);
        return;
      }

      if (data.queued) {
        queueIdRef.current = data.queueId;

        // Poll for match via Supabase realtime subscription on queue entry
        const supabase = createClient();
        const channel = supabase
          .channel(`queue:${data.queueId}`)
          .on(
            'postgres_changes',
            {
              event: 'UPDATE',
              schema: 'public',
              table: 'matchmaking_queue',
              filter: `id=eq.${data.queueId}`,
            },
            (payload: { new: { status: string; matched_game_id: string | null } }) => {
              if (payload.new.status === 'matched' && payload.new.matched_game_id) {
                setStatus('matched');
                cleanup();

                // Determine local player from the game
                supabase
                  .from('games')
                  .select('player_r, player_b')
                  .eq('id', payload.new.matched_game_id)
                  .single()
                  .then(({ data: game }: { data: { player_r: string; player_b: string } | null }) => {
                    if (game) {
                      supabase.auth.getUser().then(({ data: { user } }: { data: { user: { id: string } | null } }) => {
                        const localPlayer: PlayerColor = game.player_r === user?.id ? 'R' : 'B';
                        setMatchResult({
                          matched: true,
                          gameId: payload.new.matched_game_id!,
                          localPlayer,
                        });
                        router.push(`/play/${payload.new.matched_game_id}`);
                      });
                    }
                  });

                channel.unsubscribe();
              }
            },
          )
          .subscribe();

        return;
      }

      setStatus('error');
      setError(data.error || 'Matchmaking failed');
    } catch {
      setStatus('error');
      setError('Network error');
    }
  }, [router, cleanup]);

  const cancelSearch = useCallback(async () => {
    cleanup();
    setStatus('idle');

    await fetch('/api/matchmaking', { method: 'DELETE' });
    queueIdRef.current = null;
  }, [cleanup]);

  useEffect(() => {
    return cleanup;
  }, [cleanup]);

  return {
    status,
    error,
    matchResult,
    findMatch,
    cancelSearch,
  };
}
