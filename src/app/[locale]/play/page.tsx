'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { NavShell } from '@/components/NavShell';

export default function LobbyPage() {
  const { user, loading, needsOnboarding } = useAuth();
  const router = useRouter();

  // Authenticated + onboarded users go straight to the new-match dialog
  useEffect(() => {
    if (!loading && user && !needsOnboarding) {
      router.replace('/?new');
    }
  }, [loading, user, needsOnboarding, router]);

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

  // Loading or mid-redirect — render nothing
  return null;
}
