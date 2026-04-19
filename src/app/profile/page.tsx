'use client';

import { useEffect, useState } from 'react';
import { User } from 'react-feather';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { NavShell } from '@/components/NavShell';
import { ProfileHeader } from '@/components/profile/ProfileHeader';
import { StatsCard } from '@/components/profile/StatsCard';
import { GameHistory } from '@/components/profile/GameHistory';
import { RatingChart } from '@/components/profile/RatingChart';
import type { Rating, GameRecord } from '@/lib/supabase/types';

export default function ProfilePage() {
  const { user, profile, loading, needsOnboarding, refreshProfile } = useAuth();
  const [ratings, setRatings] = useState<Rating[]>([]);
  const [games, setGames] = useState<GameRecord[]>([]);
  const [ratingHistory, setRatingHistory] = useState<{ rating: number; created_at: string; board_size: number }[]>([]);
  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [selectedBoardSize, setSelectedBoardSize] = useState(7);

  useEffect(() => {
    if (!user) return;
    const supabase = createClient();

    supabase
      .from('ratings')
      .select('*')
      .eq('user_id', user.id)
      .then(({ data }: { data: Rating[] | null }) => setRatings(data || []));

    supabase
      .from('games')
      .select('*')
      .or(`player_r.eq.${user.id},player_b.eq.${user.id}`)
      .eq('status', 'completed')
      .order('completed_at', { ascending: false })
      .limit(50)
      .then(({ data }: { data: unknown }) => setGames((data as GameRecord[]) || []));

    supabase
      .from('rating_history')
      .select('rating, created_at, board_size')
      .eq('user_id', user.id)
      .order('created_at', { ascending: true })
      .then(({ data }: { data: { rating: number; created_at: string; board_size: number }[] | null }) => setRatingHistory(data || []));
  }, [user]);

  useEffect(() => {
    if (profile) setDisplayName(profile.display_name || '');
  }, [profile]);

  const [saveError, setSaveError] = useState<string | null>(null);

  const handleSaveProfile = async () => {
    if (!user) return;
    setSaveError(null);
    const supabase = createClient();
    const { error: updateError } = await supabase
      .from('profiles')
      .update({ display_name: displayName })
      .eq('id', user.id);
    if (updateError) {
      setSaveError('Failed to save. Please try again.');
      return;
    }
    await refreshProfile();
    setEditing(false);
  };

  if (!loading && !user) {
    return (
      <NavShell>
        <div className="max-w-lg mx-auto px-6 py-8 flex flex-col gap-6 items-center justify-center min-h-[60vh]">
          <User size={32} className="text-zinc-500" />
          <h1 className="text-xl font-bold text-zinc-200">Sign in to view your profile</h1>
          <p className="text-sm text-zinc-500 text-center">Track your games, rating, and progress.</p>
          <a href="/login?redirect=/profile" className="px-5 py-2.5 rounded-lg bg-zinc-700/80 text-zinc-200 font-semibold text-sm border border-zinc-600 hover:bg-zinc-700 transition-colors">
            Sign in
          </a>
        </div>
      </NavShell>
    );
  }

  if (!loading && user && needsOnboarding) {
    return (
      <NavShell>
        <div className="max-w-lg mx-auto px-6 py-8 flex flex-col gap-6 items-center justify-center min-h-[60vh]">
          <User size={32} className="text-zinc-500" />
          <h1 className="text-xl font-bold text-zinc-200">Complete your profile</h1>
          <p className="text-sm text-zinc-500 text-center">Set up your username before viewing your profile.</p>
          <a href="/onboarding" className="px-5 py-2.5 rounded-lg bg-zinc-700/80 text-zinc-200 font-semibold text-sm border border-zinc-600 hover:bg-zinc-700 transition-colors">
            Set up profile
          </a>
        </div>
      </NavShell>
    );
  }

  if (loading || !user || !profile) {
    return (
      <NavShell>
        <div className="flex items-center justify-center min-h-[60vh]">
          <p className="text-zinc-500">Loading...</p>
        </div>
      </NavShell>
    );
  }

  const currentRating = ratings.find(r => r.board_size === selectedBoardSize);
  const filteredHistory = ratingHistory.filter(h => h.board_size === selectedBoardSize);

  return (
    <NavShell>
      <div className="max-w-2xl mx-auto px-6 py-8 flex flex-col gap-6">
        <h1 className="text-2xl font-extrabold tracking-tight text-zinc-100">Profile</h1>

        <ProfileHeader
          profile={profile}
          editing={editing}
          displayName={displayName}
          error={saveError}
          onDisplayNameChange={setDisplayName}
          onEdit={() => setEditing(true)}
          onSave={handleSaveProfile}
          onCancel={() => { setEditing(false); setDisplayName(profile.display_name || ''); setSaveError(null); }}
        />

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

        <GameHistory games={games.filter(g => g.board_size === selectedBoardSize)} userId={user.id} />
      </div>
    </NavShell>
  );
}
