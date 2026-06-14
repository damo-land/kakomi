import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { User, LogOut, Trash2 } from 'react-feather';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { apiFetch } from '../lib/api';
import { NavShell } from '@/components/NavShell';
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
      setDeleteError('Network error — please try again');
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
        <div className="max-w-lg mx-auto px-6 py-8 flex flex-col gap-6 items-center justify-center min-h-[60vh]">
          <User size={32} className="text-ink-4" />
          <h1 className="text-xl font-serif font-medium text-ink-1">Sign in to view your profile</h1>
          <p className="text-sm text-ink-3 text-center">Track your games, rating, and progress.</p>
          <a href="/login?redirect=/profile" className="px-5 py-2.5 rounded-lg bg-surface-overlay text-ink-1 font-semibold text-sm border border-ink-rule hover:bg-surface-raised transition-colors">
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
          <User size={32} className="text-ink-4" />
          <h1 className="text-xl font-serif font-medium text-ink-1">Complete your profile</h1>
          <p className="text-sm text-ink-3 text-center">Set up your username before viewing your profile.</p>
          <a href="/onboarding" className="px-5 py-2.5 rounded-lg bg-surface-overlay text-ink-1 font-semibold text-sm border border-ink-rule hover:bg-surface-raised transition-colors">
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
          <Spinner />
        </div>
      </NavShell>
    );
  }

  const currentRating = ratings.find(r => r.board_size === selectedBoardSize);
  const filteredHistory = ratingHistory.filter(h => h.board_size === selectedBoardSize);

  return (
    <NavShell>
      <div className="max-w-2xl mx-auto px-6 py-8 flex flex-col gap-6">
        <h1 className="text-2xl font-serif font-medium tracking-tight text-ink-1">Profile</h1>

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

        {/* Tabs */}
        <div className="flex gap-6 border-b border-ink-rule">
          {(['overview', 'games'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`pb-2 text-sm font-medium transition-colors cursor-pointer capitalize ${
                activeTab === tab
                  ? 'text-ink-1 border-b border-accent'
                  : 'text-ink-3 hover:text-ink-1'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>


        {activeTab === 'overview' && (
          <>
            <StatsCard rating={currentRating} />

            {filteredHistory.length > 1 && (
              <div className="bg-surface-raised rounded-2xl border border-ink-rule p-5">
                <h3 className="font-mono text-[11px] tracking-[0.14em] uppercase text-ink-3 mb-4">Rating over time</h3>
                <RatingChart history={filteredHistory} />
              </div>
            )}

            <GameHistory games={games.filter(g => g.board_size === selectedBoardSize).slice(0, 10)} userId={user.id} />
          </>
        )}

        {activeTab === 'games' && (
          <GameHistory games={games.filter(g => g.board_size === selectedBoardSize)} userId={user.id} />
        )}

        {/* Sign out — always visible, especially important on mobile */}
        <button
          onClick={() => signOut()}
          className="flex items-center gap-2.5 text-left px-3 py-2.5 text-[13px] leading-[20px] text-ink-3 hover:text-ink-1 transition-colors cursor-pointer rounded-lg hover:bg-surface-raised mt-4"
        >
          <LogOut size={16} className="opacity-60" /> Sign out
        </button>

        {/* Danger zone — in-app account deletion (Apple Guideline 5.1.1(v)) */}
        <div className="mt-6 pt-6 border-t border-ink-rule flex flex-col gap-3">
          <h3 className="font-mono text-[11px] tracking-[0.14em] uppercase text-ink-3">Danger zone</h3>
          {!confirmDelete ? (
            <button
              onClick={() => setConfirmDelete(true)}
              className="flex items-center gap-2.5 self-start px-3 py-2.5 text-[13px] leading-[20px] text-sem-error/80 hover:text-sem-error transition-colors cursor-pointer rounded-lg hover:bg-surface-raised"
            >
              <Trash2 size={16} className="opacity-70" /> Delete account
            </button>
          ) : (
            <div className="flex flex-col gap-3 p-4 rounded-xl bg-surface-raised border border-sem-error/30">
              <p className="text-[13px] leading-[20px] text-ink-2">
                This permanently deletes your account, profile, and rating history. Your past
                games stay but are no longer linked to you. This cannot be undone.
              </p>
              {deleteError && <p className="text-[13px] text-sem-error">{deleteError}</p>}
              <div className="flex gap-2">
                <button
                  disabled={deleting}
                  onClick={handleDeleteAccount}
                  className="px-4 py-2 rounded-lg text-[13px] font-bold bg-sem-error text-surface-void hover:brightness-110 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {deleting ? 'Deleting...' : 'Delete my account'}
                </button>
                <button
                  disabled={deleting}
                  onClick={() => { setConfirmDelete(false); setDeleteError(null); }}
                  className="px-4 py-2 rounded-lg text-[13px] font-medium text-ink-3 bg-surface-base border border-ink-rule hover:text-ink-1 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </NavShell>
  );
}
