'use client';

import { Search, X } from 'react-feather';
import Link from 'next/link';
import { useMatchmaking } from '@/hooks/useMatchmaking';
import { useAuth } from '@/contexts/AuthContext';
import { NavShell } from '@/components/NavShell';

export default function LobbyPage() {
  const { user, loading, needsOnboarding } = useAuth();
  const { status, error, cancelSearch } = useMatchmaking();

  // Not signed in
  if (!loading && !user) {
    return (
      <NavShell>
        <div className="max-w-lg mx-auto px-6 py-8 flex flex-col gap-6 items-center justify-center min-h-[60vh]">
          <span className="font-serif text-accent text-5xl leading-none">囲</span>
          <h1 className="text-[28px] leading-[36px] font-serif font-medium text-ink-1">Sign in to play online</h1>
          <p className="text-[15px] leading-[23px] text-ink-1 text-center">Create an account to find opponents and track your rating.</p>
          <a href="/login?redirect=/play" className="px-5 py-2.5 rounded-lg bg-surface-overlay text-ink-1 font-semibold text-[15px] leading-[23px] border border-ink-rule hover:bg-surface-raised transition-colors">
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
          <h1 className="text-[28px] leading-[36px] font-serif font-medium text-ink-1">Complete your profile</h1>
          <p className="text-[15px] leading-[23px] text-ink-1 text-center">Set up your username before playing online.</p>
          <a href="/onboarding" className="px-5 py-2.5 rounded-lg bg-surface-overlay text-ink-1 font-semibold text-[15px] leading-[23px] border border-ink-rule hover:bg-surface-raised transition-colors">
            Set up profile
          </a>
        </div>
      </NavShell>
    );
  }

  return (
    <NavShell>
      <div className="max-w-md mx-auto px-6 py-16 flex flex-col gap-6 items-center text-center">
        <span className="font-serif text-accent text-5xl leading-none">囲</span>

        {status === 'searching' && (
          <>
            <h1 className="text-[28px] leading-[36px] font-serif font-medium text-ink-1">Searching for opponent</h1>
            <div className="flex items-center justify-center gap-3 px-6 py-3.5 rounded-lg bg-surface-sunken border border-ink-rule text-ink-2 font-medium w-full animate-pulse">
              <Search size={18} />
              Looking for a match...
            </div>
            <button
              onClick={cancelSearch}
              className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm text-ink-4 hover:text-ink-2 hover:bg-surface-raised transition-colors cursor-pointer"
            >
              <X size={16} />
              Cancel
            </button>
            <p className="text-[13px] leading-[20px] text-ink-3 mt-4">
              No luck? <Link href="/?new" className="text-accent hover:text-accent-dim transition-colors">Invite a friend</Link> instead.
            </p>
          </>
        )}

        {status === 'matched' && (
          <>
            <h1 className="text-[28px] leading-[36px] font-serif font-medium text-ink-1">Match found</h1>
            <div className="flex items-center justify-center gap-3 px-6 py-3.5 rounded-lg bg-surface-sunken border border-sem-win/50 text-sem-win font-medium w-full">
              Loading game...
            </div>
          </>
        )}

        {status === 'idle' && (
          <>
            <h1 className="text-[28px] leading-[36px] font-serif font-medium text-ink-1">Matchmaking</h1>
            <p className="text-[15px] leading-[23px] text-ink-2">
              Use the new match dialog to find an opponent or invite a friend.
            </p>
            <Link
              href="/?new"
              className="px-5 py-2.5 rounded-lg bg-accent text-surface-void font-bold text-[15px] hover:brightness-110 shadow-md shadow-accent/20 transition-all"
            >
              New match
            </Link>
          </>
        )}

        {error && (
          <p className="text-sm text-sem-error text-center">{error}</p>
        )}
      </div>
    </NavShell>
  );
}
