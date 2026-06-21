'use client';

import { useEffect, useState, useRef } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { NavShell } from '@/components/NavShell';

/**
 * Thin redirect page for invite links.
 * - Signed in: auto-joins and redirects to /play/[gameId]
 * - Not signed in: shows sign-in prompt
 */
export default function JoinPage() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const joiningRef = useRef(false);

  // Auto-join when signed in
  useEffect(() => {
    if (authLoading || !user || joiningRef.current) return;
    joiningRef.current = true;
    queueMicrotask(() => setJoining(true));

    fetch('/api/games/invite/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    })
      .then(async res => {
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || 'Failed to join');
          setJoining(false);
          return;
        }
        router.replace(`/play/${data.gameId}`);
      })
      .catch(() => {
        setError('Failed to join match');
        setJoining(false);
      });
  }, [user, authLoading, code, joining, router]);

  if (authLoading || joining) {
    return (
      <div className="min-h-dvh bg-surface-void flex items-center justify-center">
        <p className="text-ink-3">{joining ? 'Joining match...' : 'Loading...'}</p>
      </div>
    );
  }

  // Not signed in
  if (!user) {
    return (
      <NavShell>
        <div className="max-w-md mx-auto px-6 py-16 flex flex-col gap-6 items-center text-center">
          <span className="font-serif text-accent text-5xl leading-none">囲</span>
          <h1 className="text-[28px] leading-[36px] font-serif font-medium text-ink-1">
            Join a match
          </h1>
          <p className="text-[15px] leading-[23px] text-ink-1">
            Sign in to join this match.
          </p>
          <a
            href={`/login?redirect=/play/join/${code}`}
            className="px-5 py-2.5 rounded-lg bg-accent text-surface-void font-bold text-[15px] hover:brightness-110 shadow-md shadow-accent/20 transition-all"
          >
            Sign in
          </a>
        </div>
      </NavShell>
    );
  }

  // Error state
  if (error) {
    return (
      <NavShell>
        <div className="max-w-md mx-auto px-6 py-16 flex flex-col gap-6 items-center text-center">
          <h1 className="text-[28px] leading-[36px] font-serif font-medium text-ink-1">{error}</h1>
          <p className="text-[15px] leading-[23px] text-ink-2">
            The invite may have expired or the match already started.
          </p>
          <button
            onClick={() => router.push('/')}
            className="px-5 py-2.5 rounded-lg bg-surface-overlay text-ink-1 font-semibold text-[15px] border border-ink-rule hover:bg-surface-raised transition-colors cursor-pointer"
          >
            Back to game
          </button>
        </div>
      </NavShell>
    );
  }

  return null;
}
