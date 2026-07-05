'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { NavShell } from '@/components/NavShell';
import { ProfileHeader } from '@/components/profile/ProfileHeader';
import { StatsCard } from '@/components/profile/StatsCard';
import { GameHistory } from '@/components/profile/GameHistory';
import { RatingChart } from '@/components/profile/RatingChart';
import { ScreenHead } from '@/components/brand/ScreenHead';
import { PillLink } from '@/components/brand/PillButton';
import { TextButton } from '@/components/brand/TextLink';
import type { Rating, GameRecord } from '@/lib/supabase/types';
import { Spinner } from '@/components/Spinner';

export default function ProfilePage() {
  const { user, profile, loading, needsOnboarding, refreshProfile, signOut } = useAuth();
  const [ratings, setRatings] = useState<Rating[]>([]);
  const [games, setGames] = useState<GameRecord[]>([]);
  const [ratingHistory, setRatingHistory] = useState<{ rating: number; created_at: string; board_size: number }[]>([]);
  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const selectedBoardSize = 7;
  const [activeTab, setActiveTab] = useState<'overview' | 'games'>('overview');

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
    if (profile) queueMicrotask(() => setDisplayName(profile.display_name || ''));
  }, [profile]);

  const [saveError, setSaveError] = useState<string | null>(null);

  const handleSaveProfile = async () => {
    if (!user) return;
    setSaveError(null);
    const supabase = createClient();
    const { error: updateError } = await supabase
      .from('profiles')
      .update({ display_name: displayName })
      .eq('id', user.id)
      .select()
      .single();
    if (updateError) {
      setSaveError('That name did not save. Try again.');
      return;
    }
    await refreshProfile();
    setEditing(false);
  };

  if (!loading && !user) {
    return (
      <NavShell>
        <div className="max-w-lg mx-auto px-6 py-10 flex flex-col gap-6">
          <ScreenHead eyebrow="Profile">Sign in to see your record</ScreenHead>
          <p className="type-body text-faded">An account tracks your games, rating and progress.</p>
          <div>
            <PillLink href="/login?redirect=/profile" small>Sign in</PillLink>
          </div>
        </div>
      </NavShell>
    );
  }

  if (!loading && user && needsOnboarding) {
    return (
      <NavShell>
        <div className="max-w-lg mx-auto px-6 py-10 flex flex-col gap-6">
          <ScreenHead eyebrow="Profile">One step left</ScreenHead>
          <p className="type-body text-faded">Pick a username before viewing your profile.</p>
          <div>
            <PillLink href="/onboarding" small>Set up your profile</PillLink>
          </div>
        </div>
      </NavShell>
    );
  }

  if (loading || !user || !profile) {
    return (
      <NavShell>
        <div className="flex items-center justify-center min-h-[60vh]">
          <Spinner />
        </div>
      </NavShell>
    );
  }

  const currentRating = ratings.find(r => r.board_size === selectedBoardSize);
  const filteredHistory = ratingHistory.filter(h => h.board_size === selectedBoardSize);

  return (
    <NavShell>
      <div className="max-w-2xl mx-auto px-6 py-10 flex flex-col gap-7">
        <ScreenHead eyebrow="Profile">Your record</ScreenHead>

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

        {/* Tabs: lowercase words, the travelling dot */}
        <div className="flex gap-6">
          {(['overview', 'games'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`relative pb-2 text-[15px] font-medium transition-colors cursor-pointer ${
                activeTab === tab ? 'text-ink' : 'text-faded hover:text-ink'
              }`}
            >
              {tab}
              {activeTab === tab && (
                <span aria-hidden className="absolute left-1/2 -translate-x-1/2 bottom-0 w-1.5 h-1.5 rounded-full bg-prime" />
              )}
            </button>
          ))}
        </div>

        {activeTab === 'overview' && (
          <>
            <StatsCard rating={currentRating} />
            {filteredHistory.length > 1 && <RatingChart history={filteredHistory} />}
          </>
        )}

        {activeTab === 'games' && (
          <GameHistory games={games.filter(g => g.board_size === selectedBoardSize)} userId={user.id} />
        )}

        <div className="pt-2">
          <TextButton onClick={() => signOut()} className="text-faded hover:text-ink">
            sign out
          </TextButton>
        </div>
      </div>
    </NavShell>
  );
}
