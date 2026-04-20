'use client';

import { useState } from 'react';
import { Search, X } from 'react-feather';
import { useMatchmaking } from '@/hooks/useMatchmaking';
import { useAuth } from '@/contexts/AuthContext';
import { PLAYER_CONFIG } from '@/lib/types';
import { NavShell } from '@/components/NavShell';

function getGreeting(): { eyebrow: string; greeting: string } {
  const hour = new Date().getHours();
  if (hour < 12) return { eyebrow: 'Morning session', greeting: 'Good morning' };
  if (hour < 17) return { eyebrow: 'Afternoon session', greeting: 'Good afternoon' };
  return { eyebrow: 'Evening session', greeting: 'Good evening' };
}

const MODE_TILES = [
  {
    size: 7,
    title: 'Duel · 7×7',
    desc: 'The classic — two minds, one board.',
    stones: ['R', 'B'] as const,
  },
  {
    size: 9,
    title: 'Duel · 9×9',
    desc: 'More room to manoeuvre. Walls matter more.',
    stones: ['R', 'B'] as const,
  },
  {
    size: 13,
    title: 'Duel · 13×13',
    desc: 'The long game. Territory at scale.',
    stones: ['R', 'B'] as const,
  },
];

export default function LobbyPage() {
  const { user, profile, loading, needsOnboarding } = useAuth();
  const { status, error, findMatch, cancelSearch } = useMatchmaking();
  const [selectedSize, setSelectedSize] = useState(7);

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

  const { eyebrow, greeting } = getGreeting();
  const displayName = profile?.display_name || profile?.username || '';

  return (
    <NavShell>
      <div className="max-w-3xl mx-auto px-6 py-10 flex flex-col gap-10">
        {/* Greeting */}
        <div>
          <div className="flex items-center gap-2 mb-3">
            <span className="font-serif text-accent text-sm leading-none">囲</span>
            <span className="font-mono text-[11px] tracking-[0.14em] uppercase text-ink-3">· {eyebrow}</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-serif font-medium tracking-tight text-ink-1">
            {greeting}, {displayName}.
          </h1>
          <p className="text-[15px] leading-[23px] text-ink-2 mt-2">The board is waiting.</p>
        </div>

        {/* Mode tiles */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {MODE_TILES.map(tile => {
            const isSelected = selectedSize === tile.size;
            return (
              <button
                key={tile.size}
                onClick={() => setSelectedSize(tile.size)}
                disabled={status === 'searching'}
                className={`group flex flex-col items-start gap-3 p-5 rounded-xl border text-left transition-all duration-[120ms] cursor-pointer disabled:cursor-not-allowed
                  ${isSelected
                    ? 'bg-surface-overlay border-ink-rule-strong'
                    : 'bg-surface-raised border-ink-rule hover:border-ink-rule-strong hover:-translate-y-px'
                  }
                `}
              >
                {/* Player stones */}
                <div className="flex gap-1.5">
                  {tile.stones.map(s => (
                    <div
                      key={s}
                      className={`w-3 h-3 rounded-full ${PLAYER_CONFIG[s].stoneClass}`}
                    />
                  ))}
                </div>

                <div>
                  <h3 className="font-serif font-medium text-[20px] leading-[26px] text-ink-1">{tile.title}</h3>
                  <p className="text-[15px] leading-[23px] text-ink-2 mt-1">{tile.desc}</p>
                </div>

                <div className="w-full border-t border-ink-rule mt-1 pt-3">
                  <span className="font-mono text-[11px] tracking-[0.1em] uppercase text-ink-4">
                    Rated
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Match actions */}
        <div className="flex flex-col items-center gap-4">
          {status === 'idle' && (
            <button
              onClick={() => findMatch(selectedSize)}
              className="px-8 py-3 rounded-lg bg-accent text-surface-void font-semibold text-[15px] leading-[23px] hover:brightness-110 transition-all duration-[120ms] cursor-pointer"
            >
              Find match
            </button>
          )}

          {status === 'searching' && (
            <>
              <div className="flex items-center justify-center gap-3 px-6 py-3.5 rounded-lg bg-surface-sunken border border-ink-rule text-ink-2 font-medium w-full max-w-sm">
                <Search size={18} className="animate-pulse" />
                Searching for opponent...
              </div>
              <button
                onClick={cancelSearch}
                className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm text-ink-4 hover:text-ink-2 hover:bg-surface-raised transition-colors cursor-pointer"
              >
                <X size={16} />
                Cancel
              </button>
            </>
          )}

          {status === 'matched' && (
            <div className="flex items-center justify-center gap-3 px-6 py-3.5 rounded-lg bg-surface-sunken border border-sem-win/50 text-sem-win font-medium">
              Match found! Loading game...
            </div>
          )}

          {error && (
            <p className="text-sm text-sem-error text-center">{error}</p>
          )}
        </div>
      </div>
    </NavShell>
  );
}
