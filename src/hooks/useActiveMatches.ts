'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';

export interface ActiveMatch {
  id: string;
  status: 'waiting' | 'active';
  /** Display names of the other seated players, in seat order. */
  opponents: string[];
  /** Seats in the match. */
  playerCount: number;
  /** Seats taken so far, including the user's. */
  filled: number;
}

type Row = {
  id: string;
  status: 'waiting' | 'active';
  player_r: string | null;
  player_b: string | null;
  player_g: string | null;
  player_y: string | null;
  player_count: number;
  created_at: string;
};

/** Same cutoff as /api/games/open: a waiting game this old was left behind. */
const WAITING_MAX_AGE_MS = 30 * 60 * 1000;
/** Nothing closes a match a player dropped out of, so cap active rows too. */
const ACTIVE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * The signed-in user's unfinished online matches: status `waiting` or
 * `active` with the user in any seat. Empty when signed out.
 *
 * Abandoned matches can stay `waiting` or `active` for good (closing the tab
 * or dropping mid-game writes nothing), so rows are bounded by age: waiting
 * games older than 30 minutes and active ones older than 24 hours are left out.
 */
export function useActiveMatches(): ActiveMatch[] {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [result, setResult] = useState<{ userId: string; matches: ActiveMatch[] } | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const supabase = createClient();

    (async () => {
      const now = Date.now();
      const { data } = await supabase
        .from('games')
        .select('id, status, player_r, player_b, player_g, player_y, player_count, created_at')
        .in('status', ['waiting', 'active'])
        .or(`player_r.eq.${userId},player_b.eq.${userId},player_g.eq.${userId},player_y.eq.${userId}`)
        .gte('created_at', new Date(now - ACTIVE_MAX_AGE_MS).toISOString())
        .order('created_at', { ascending: false })
        .limit(10);
      const rows = ((data as Row[] | null) ?? []).filter(
        r => r.status !== 'waiting' || now - Date.parse(r.created_at) < WAITING_MAX_AGE_MS,
      );

      const seats = (r: Row) =>
        [r.player_r, r.player_b, r.player_g, r.player_y].filter((id): id is string => !!id);

      const others = (r: Row) => seats(r).filter(id => id !== userId);

      const ids = [...new Set(rows.flatMap(others))];
      const names: Record<string, string> = {};
      if (ids.length > 0) {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, display_name, username')
          .in('id', ids);
        for (const p of (profiles as { id: string; display_name: string | null; username: string }[] | null) ?? []) {
          names[p.id] = p.display_name || p.username;
        }
      }

      if (cancelled) return;
      setResult({
        userId,
        matches: rows.map(r => ({
          id: r.id,
          status: r.status,
          opponents: others(r).map(id => names[id]).filter((n): n is string => !!n),
          playerCount: r.player_count,
          filled: seats(r).length,
        })),
      });
    })().catch(() => {
      if (!cancelled) setResult({ userId, matches: [] });
    });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Stale results from a previous account never show.
  return userId && result?.userId === userId ? result.matches : [];
}
