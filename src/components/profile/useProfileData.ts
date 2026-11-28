'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { Rating, GameRecord } from '@/lib/supabase/types';

export interface RatingPoint {
  rating: number;
  created_at: string;
  board_size: number;
}

export interface ProfileData {
  ratings: Rating[];
  games: GameRecord[];
  ratingHistory: RatingPoint[];
  /** The fetch for the current user id has finished. */
  loaded: boolean;
}

/** Ratings, completed games and rating history for one player. Shared by the
 *  own and public profile so both read the same rows the same way. */
export function useProfileData(userId: string | undefined): ProfileData {
  const [data, setData] = useState<ProfileData & { userId?: string }>({
    ratings: [],
    games: [],
    ratingHistory: [],
    loaded: false,
  });

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const supabase = createClient();

    Promise.all([
      supabase.from('ratings').select('*').eq('user_id', userId),
      supabase
        .from('games')
        .select('*')
        .or(`player_r.eq.${userId},player_b.eq.${userId}`)
        .eq('status', 'completed')
        .order('completed_at', { ascending: false })
        .limit(50),
      supabase
        .from('rating_history')
        .select('rating, created_at, board_size')
        .eq('user_id', userId)
        .order('created_at', { ascending: true }),
    ]).then(([ratingsRes, gamesRes, historyRes]) => {
      if (cancelled) return;
      setData({
        userId,
        ratings: (ratingsRes.data as Rating[] | null) || [],
        games: (gamesRes.data as GameRecord[] | null) || [],
        ratingHistory: (historyRes.data as RatingPoint[] | null) || [],
        loaded: true,
      });
    }).catch(() => {
      // A failed load still renders the screen (empty record), so sign out and
      // delete stay reachable instead of a spinner that never ends.
      if (cancelled) return;
      setData({ userId, ratings: [], games: [], ratingHistory: [], loaded: true });
    });

    return () => { cancelled = true; };
  }, [userId]);

  // Rows from a previous player never leak into the next one.
  if (data.userId !== userId) {
    return { ratings: [], games: [], ratingHistory: [], loaded: false };
  }
  return data;
}
