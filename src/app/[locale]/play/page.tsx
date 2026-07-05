'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { NavShell } from '@/components/NavShell';
import { ScreenHead } from '@/components/brand/ScreenHead';
import { PillLink } from '@/components/brand/PillButton';

export default function LobbyPage() {
  const { user, loading, needsOnboarding } = useAuth();
  const router = useRouter();

  // Authenticated + onboarded users go straight to the new-match sheet
  useEffect(() => {
    if (!loading && user && !needsOnboarding) {
      router.replace('/?new');
    }
  }, [loading, user, needsOnboarding, router]);

  // Not signed in
  if (!loading && !user) {
    return (
      <NavShell>
        <div className="max-w-lg mx-auto px-6 py-10 flex flex-col gap-6">
          <ScreenHead eyebrow="Play online">Online needs an account</ScreenHead>
          <p className="type-body text-faded">An account finds you opponents and keeps your rating.</p>
          <div>
            <PillLink href="/login?redirect=/play" small>Sign in</PillLink>
          </div>
        </div>
      </NavShell>
    );
  }

  if (!loading && user && needsOnboarding) {
    return (
      <NavShell>
        <div className="max-w-lg mx-auto px-6 py-10 flex flex-col gap-6">
          <ScreenHead eyebrow="Play online">One step left</ScreenHead>
          <p className="type-body text-faded">Pick a username before playing online.</p>
          <div>
            <PillLink href="/onboarding" small>Set up your profile</PillLink>
          </div>
        </div>
      </NavShell>
    );
  }

  // Loading or mid-redirect — render nothing
  return null;
}
