import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { apiFetch } from '../lib/api';
import { NavShell } from '@/components/NavShell';
import { ScreenHead } from '@/components/brand/ScreenHead';
import { PillLink } from '@/components/brand/PillButton';
import { TextButton } from '@/components/brand/TextLink';
import { ProfileHeader } from '@/components/profile/ProfileHeader';
import { StatsCard } from '@/components/profile/StatsCard';
import { GameHistory } from '@/components/profile/GameHistory';
import { RatingChart } from '@/components/profile/RatingChart';
import type { Rating, GameRecord } from '@/lib/supabase/types';
import { Spinner } from '@/components/Spinner';

export function Profile() {
  const { user, profile, loading, needsOnboarding, refreshProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleDeleteAccount = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await apiFetch('/api/account/delete', { method: 'POST' });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setDeleteError(d.error || 'Failed to delete account');
        setDeleting(false);
        return;
      }
      await signOut();
      navigate('/', { replace: true });
    } catch {
      setDeleteError('The network dropped. Try again.');
      setDeleting(false);
    }
  };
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
      setSaveError('Failed to save. Please try again.');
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

        {/* Sign out — always visible, especially important on mobile */}
        <div className="pt-2">
          <TextButton onClick={() => signOut()} className="text-faded hover:text-ink">
            sign out
          </TextButton>
        </div>

        {/* Danger zone — in-app account deletion (Apple Guideline 5.1.1(v)) */}
        <div className="mt-6 pt-6 border-t border-hair flex flex-col gap-3">
          <h3 className="type-micro text-faded">Danger zone</h3>
          {!confirmDelete ? (
            <TextButton
              onClick={() => setConfirmDelete(true)}
              className="self-start text-coral-deep"
            >
              delete my account
            </TextButton>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="type-label text-faded">
                This permanently deletes your account, profile and rating history. Your past
                games stay but are no longer linked to you. This cannot be undone.
              </p>
              {deleteError && <p className="type-label text-coral-deep">{deleteError}</p>}
              <div className="flex items-center gap-5">
                <TextButton
                  disabled={deleting}
                  onClick={handleDeleteAccount}
                  className="text-coral-deep disabled:opacity-40"
                >
                  {deleting ? 'deleting' : 'yes, delete my account'}
                </TextButton>
                <TextButton
                  disabled={deleting}
                  onClick={() => { setConfirmDelete(false); setDeleteError(null); }}
                  className="text-faded hover:text-ink"
                >
                  cancel
                </TextButton>
              </div>
            </div>
          )}
        </div>
      </div>
    </NavShell>
  );
}
