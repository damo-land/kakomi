'use client';

import { useEffect, useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { NavShell } from '@/components/NavShell';
import { ScreenHead } from '@/components/brand/ScreenHead';
import { Spinner } from '@/components/Spinner';
import { ProfileView } from '@/components/profile/ProfileView';
import { useProfileData } from '@/components/profile/useProfileData';
import type { Profile } from '@/lib/supabase/types';

/** Another player's profile, shared by the Next `/profile/[username]` page and the SPA route. */
export function PublicProfileScreen({ username }: { username: string }) {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [lookup, setLookup] = useState<{ username: string; profile: Profile | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    createClient()
      .from('profiles')
      .select('*')
      .eq('username', username)
      .single()
      .then(({ data, error }: { data: unknown; error: unknown }) => {
        if (cancelled) return;
        setLookup({ username, profile: error || !data ? null : (data as Profile) });
      });
    return () => { cancelled = true; };
  }, [username]);

  // Ignore a lookup left over from a previous username.
  const current = lookup?.username === username ? lookup : null;
  const profile = current?.profile ?? null;
  const isSelf = !!user && !!profile && profile.id === user.id;

  // Your own name in the ranks opens the `you` tab. Replace, so back skips this hop.
  useEffect(() => {
    if (!authLoading && isSelf) router.replace('/profile');
  }, [authLoading, isSelf, router]);

  const data = useProfileData(profile && !isSelf ? profile.id : undefined);

  if (current && !profile) {
    return (
      <NavShell back="/leaderboard">
        <div className="mx-auto max-w-measure box-content px-6 pt-6 pb-10">
          <ScreenHead eyebrow="Player">No player by that name</ScreenHead>
        </div>
      </NavShell>
    );
  }

  if (!profile || authLoading || isSelf || !data.loaded) {
    return (
      <NavShell back="/leaderboard">
        <div className="flex items-center justify-center min-h-[60vh]">
          {!isSelf && <Spinner />}
        </div>
      </NavShell>
    );
  }

  return (
    <NavShell back="/leaderboard">
      <ProfileView profile={profile} eyebrow="Player" data={data} className="pt-6 pb-10" />
    </NavShell>
  );
}
