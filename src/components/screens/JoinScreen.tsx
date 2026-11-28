'use client';

import { useEffect, useState, useRef } from 'react';
import { useRouter } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { NavShell } from '@/components/NavShell';
import { ScreenHead } from '@/components/brand/ScreenHead';
import { PillLink } from '@/components/brand/PillButton';
import { TextButton } from '@/components/brand/TextLink';
import { Spinner } from '@/components/Spinner';
import { apiFetch } from '@/lib/api';

/**
 * Thin redirect page for invite links.
 * - Signed in: auto-joins and redirects to /play/[gameId]
 * - Not signed in: shows sign-in prompt
 */
export function JoinScreen({ code }: { code: string }) {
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

    apiFetch('/api/games/invite/join', {
      method: 'POST',
      body: JSON.stringify({ code }),
    })
      .then(async res => {
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || 'That invite did not work');
          setJoining(false);
          return;
        }
        router.replace(`/play/${data.gameId}`);
      })
      .catch(() => {
        setError('That invite did not work');
        setJoining(false);
      });
  }, [user, authLoading, code, joining, router]);

  if (authLoading || joining) {
    return (
      <div className="min-h-dvh bg-paper flex items-center justify-center pt-[var(--top-pad)]">
        <Spinner />
      </div>
    );
  }

  // Not signed in
  if (!user) {
    return (
      <NavShell back="/">
        <div className="mx-auto max-w-measure box-content px-6 pt-6 pb-16 flex flex-col gap-6">
          <ScreenHead eyebrow="Invite">You&apos;re invited</ScreenHead>
          <p className="type-body text-faded">Sign in and the seat is yours.</p>
          <div>
            <PillLink href={`/login?redirect=/play/join/${code}`}>Sign in</PillLink>
          </div>
        </div>
      </NavShell>
    );
  }

  // Error state
  if (error) {
    return (
      <NavShell back="/">
        <div className="mx-auto max-w-measure box-content px-6 pt-6 pb-16 flex flex-col gap-6">
          <ScreenHead eyebrow="Invite">{error}</ScreenHead>
          <p className="type-body text-faded">
            The invite may have expired, or the match already started.
          </p>
          <div>
            <TextButton onClick={() => router.push('/')} arrow="back">
              back to play
            </TextButton>
          </div>
        </div>
      </NavShell>
    );
  }

  return null;
}
