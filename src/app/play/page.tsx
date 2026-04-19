'use client';

import { useState } from 'react';
import { Search, X, Globe } from 'react-feather';
import { useMatchmaking } from '@/hooks/useMatchmaking';
import { useAuth } from '@/contexts/AuthContext';
import { VALID_BOARD_SIZES } from '@/lib/types';
import { NavShell } from '@/components/NavShell';

export default function LobbyPage() {
  const { user, profile, loading, needsOnboarding } = useAuth();
  const { status, error, findMatch, cancelSearch } = useMatchmaking();
  const [selectedSize, setSelectedSize] = useState(7);

  // Not signed in — prompt to sign in
  if (!loading && !user) {
    return (
      <NavShell>
        <div className="max-w-lg mx-auto px-6 py-8 flex flex-col gap-6 items-center justify-center min-h-[60vh]">
          <Globe size={32} className="text-zinc-500" />
          <h1 className="text-xl font-bold text-zinc-200">Sign in to play online</h1>
          <p className="text-sm text-zinc-500 text-center">Create an account to find opponents and track your rating.</p>
          <a href="/login?redirect=/play" className="px-5 py-2.5 rounded-lg bg-zinc-700/80 text-zinc-200 font-semibold text-sm border border-zinc-600 hover:bg-zinc-700 transition-colors">
            Sign in
          </a>
        </div>
      </NavShell>
    );
  }

  // Signed in but no profile — redirect to onboarding
  if (!loading && user && needsOnboarding) {
    return (
      <NavShell>
        <div className="max-w-lg mx-auto px-6 py-8 flex flex-col gap-6 items-center justify-center min-h-[60vh]">
          <h1 className="text-xl font-bold text-zinc-200">Complete your profile</h1>
          <p className="text-sm text-zinc-500 text-center">Set up your username before playing online.</p>
          <a href="/onboarding" className="px-5 py-2.5 rounded-lg bg-zinc-700/80 text-zinc-200 font-semibold text-sm border border-zinc-600 hover:bg-zinc-700 transition-colors">
            Set up profile
          </a>
        </div>
      </NavShell>
    );
  }

  return (
    <NavShell>
      <div className="max-w-lg mx-auto px-6 py-8 flex flex-col gap-8">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-zinc-100">Play online</h1>
          {profile && (
            <p className="text-sm text-zinc-500 mt-1">
              Playing as <span className="text-zinc-300 font-medium">{profile.display_name || profile.username}</span>
            </p>
          )}
        </div>

        {/* Board size selector */}
        <div className="flex flex-col gap-3">
          <span className="text-sm text-zinc-400">Board size</span>
          <div className="flex gap-2">
            {VALID_BOARD_SIZES.map(size => (
              <button
                key={size}
                onClick={() => setSelectedSize(size)}
                disabled={status === 'searching'}
                className={`flex-1 px-4 py-3 rounded-lg text-sm font-semibold border transition-all cursor-pointer disabled:cursor-not-allowed ${
                  selectedSize === size
                    ? 'bg-zinc-700/50 text-zinc-200 border-zinc-600'
                    : 'bg-zinc-800/50 text-zinc-500 border-zinc-700/40 hover:text-zinc-300 hover:border-zinc-600'
                }`}
              >
                {size} × {size}
              </button>
            ))}
          </div>
        </div>

        {/* Find match button */}
        {status === 'idle' && (
          <button
            onClick={() => findMatch(selectedSize)}
            className="flex items-center justify-center gap-3 px-6 py-3.5 rounded-lg bg-zinc-700/80 text-zinc-200 font-semibold text-base border border-zinc-600 hover:bg-zinc-700 hover:text-zinc-100 transition-all cursor-pointer"
          >
            <Globe size={18} />
            Find match
          </button>
        )}

        {status === 'searching' && (
          <div className="flex flex-col items-center gap-4">
            <div className="flex items-center justify-center gap-3 px-6 py-3.5 rounded-lg bg-zinc-900 border border-zinc-700/50 text-zinc-300 font-medium w-full">
              <Search size={18} className="animate-pulse" />
              Searching for opponent...
            </div>
            <button
              onClick={cancelSearch}
              className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800/60 transition-colors cursor-pointer"
            >
              <X size={16} />
              Cancel
            </button>
          </div>
        )}

        {status === 'matched' && (
          <div className="flex items-center justify-center gap-3 px-6 py-3.5 rounded-lg bg-zinc-900 border border-emerald-700/50 text-emerald-400 font-medium">
            Match found! Loading game...
          </div>
        )}

        {error && (
          <p className="text-sm text-rose-400 text-center">{error}</p>
        )}
      </div>
    </NavShell>
  );
}
