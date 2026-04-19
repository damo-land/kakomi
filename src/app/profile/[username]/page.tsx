'use client';

import { useEffect, useState, use } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { NavShell } from '@/components/NavShell';
import { StatsCard } from '@/components/profile/StatsCard';
import { GameHistory } from '@/components/profile/GameHistory';
import { RatingChart } from '@/components/profile/RatingChart';
import type { Profile, Rating, GameRecord } from '@/lib/supabase/types';

export default function PublicProfilePage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = use(params);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ratings, setRatings] = useState<Rating[]>([]);
  const [games, setGames] = useState<GameRecord[]>([]);
  const [ratingHistory, setRatingHistory] = useState<{ rating: number; created_at: string; board_size: number }[]>([]);
  const [selectedBoardSize, setSelectedBoardSize] = useState(7);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createClient();

    supabase
      .from('profiles')
      .select('*')
      .eq('username', username)
      .single()
      .then(({ data, error: err }: { data: unknown; error: unknown }) => {
        if (err || !data) {
          setError('Player not found');
          setLoading(false);
          return;
        }
        const profileData = data as Profile;
        setProfile(profileData);

        Promise.all([
          supabase.from('ratings').select('*').eq('user_id', profileData.id),
          supabase
            .from('games')
            .select('*')
            .or(`player_r.eq.${profileData.id},player_b.eq.${profileData.id}`)
            .eq('status', 'completed')
            .order('completed_at', { ascending: false })
            .limit(50),
          supabase
            .from('rating_history')
            .select('rating, created_at, board_size')
            .eq('user_id', profileData.id)
            .order('created_at', { ascending: true }),
        ]).then(([ratingsRes, gamesRes, historyRes]) => {
          setRatings(ratingsRes.data || []);
          setGames((gamesRes.data as GameRecord[]) || []);
          setRatingHistory(historyRes.data || []);
          setLoading(false);
        });
      });
  }, [username]);

  if (loading) {
    return (
      <NavShell>
        <div className="flex items-center justify-center h-full">
          <p className="text-ink-4">Loading...</p>
        </div>
      </NavShell>
    );
  }

  if (error || !profile) {
    return (
      <NavShell>
        <div className="flex flex-col items-center justify-center h-full gap-4">
          <p className="text-sem-error">{error || 'Player not found'}</p>
          <Link href="/" className="text-sm text-ink-3 hover:text-ink-1 transition-colors">
            Back home
          </Link>
        </div>
      </NavShell>
    );
  }

  const currentRating = ratings.find(r => r.board_size === selectedBoardSize);
  const filteredHistory = ratingHistory.filter(h => h.board_size === selectedBoardSize);

  return (
    <NavShell>
      <div className="max-w-2xl mx-auto px-6 py-8 flex flex-col gap-6">
        <h1 className="text-2xl font-serif font-medium tracking-tight text-ink-1">
          {profile.display_name || profile.username}
        </h1>

        {/* Profile info */}
        <div className="bg-surface-raised rounded-2xl border border-ink-rule p-5 flex items-center gap-5">
          <div className="w-14 h-14 rounded-full bg-surface-overlay flex items-center justify-center text-xl font-bold text-ink-2 shrink-0">
            {(profile.display_name || profile.username).charAt(0).toUpperCase()}
          </div>
          <div>
            <h2 className="text-lg font-bold text-ink-1">{profile.display_name || profile.username}</h2>
            <p className="text-sm text-ink-3">@{profile.username}</p>
            <p className="text-xs text-ink-4 mt-1">
              Joined {new Date(profile.created_at).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
            </p>
          </div>
        </div>

        {/* Board size tabs */}
        <div className="flex gap-2">
          {[7, 9, 13].map(size => (
            <button
              key={size}
              onClick={() => setSelectedBoardSize(size)}
              className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition-all cursor-pointer border ${
                selectedBoardSize === size
                  ? 'bg-surface-overlay text-ink-1 border-ink-rule-strong'
                  : 'bg-surface-base text-ink-3 border-ink-rule hover:text-ink-1 hover:border-ink-rule-strong'
              }`}
            >
              {size} × {size}
            </button>
          ))}
        </div>

        <StatsCard rating={currentRating} />

        {filteredHistory.length > 1 && (
          <div className="bg-surface-raised rounded-2xl border border-ink-rule p-5">
            <h3 className="font-mono text-[11px] tracking-[0.14em] uppercase text-ink-3 mb-4">Rating over time</h3>
            <RatingChart history={filteredHistory} />
          </div>
        )}

        <GameHistory games={games} userId={profile.id} />
      </div>
    </NavShell>
  );
}
