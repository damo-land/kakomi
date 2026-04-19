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
          <p className="text-zinc-500">Loading...</p>
        </div>
      </NavShell>
    );
  }

  if (error || !profile) {
    return (
      <NavShell>
        <div className="flex flex-col items-center justify-center h-full gap-4">
          <p className="text-rose-400">{error || 'Player not found'}</p>
          <Link href="/" className="text-sm text-zinc-400 hover:text-zinc-200 transition-colors">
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
        <h1 className="text-2xl font-extrabold tracking-tight text-zinc-100">
          {profile.display_name || profile.username}
        </h1>

        {/* Profile info */}
        <div className="bg-zinc-900 rounded-2xl border border-zinc-700/50 p-5 flex items-center gap-5">
          <div className="w-14 h-14 rounded-full bg-zinc-700 flex items-center justify-center text-xl font-bold text-zinc-300 shrink-0">
            {(profile.display_name || profile.username).charAt(0).toUpperCase()}
          </div>
          <div>
            <h2 className="text-lg font-bold text-zinc-100">{profile.display_name || profile.username}</h2>
            <p className="text-sm text-zinc-500">@{profile.username}</p>
            <p className="text-xs text-zinc-600 mt-1">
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
                  ? 'bg-zinc-700/50 text-zinc-200 border-zinc-600'
                  : 'bg-zinc-800/50 text-zinc-500 border-zinc-700/40 hover:text-zinc-300 hover:border-zinc-600'
              }`}
            >
              {size} × {size}
            </button>
          ))}
        </div>

        <StatsCard rating={currentRating} />

        {filteredHistory.length > 1 && (
          <div className="bg-zinc-900 rounded-2xl border border-zinc-700/50 p-5">
            <h3 className="text-sm font-medium text-zinc-400 mb-4">Rating over time</h3>
            <RatingChart history={filteredHistory} />
          </div>
        )}

        <GameHistory games={games} userId={profile.id} />
      </div>
    </NavShell>
  );
}
