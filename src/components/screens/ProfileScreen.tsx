'use client';

import { useAuth } from '@/contexts/AuthContext';
import { NavShell } from '@/components/NavShell';
import { ScreenHead } from '@/components/brand/ScreenHead';
import { PillLink } from '@/components/brand/PillButton';
import { TextLink } from '@/components/brand/TextLink';
import { Spinner } from '@/components/Spinner';
import { ProfileView } from '@/components/profile/ProfileView';
import { AccountMenu } from '@/components/profile/AccountMenu';
import { useProfileData } from '@/components/profile/useProfileData';

/** The `you` tab, shared by the Next `/profile` page and the SPA route.
 *  Signed out it is a sign-in screen; signed in it is your profile. */
export function ProfileScreen() {
  const { user, profile, loading, needsOnboarding } = useAuth();
  const data = useProfileData(user?.id);

  if (!loading && !user) {
    return (
      <NavShell>
        <div className="mx-auto max-w-measure box-content px-6 pt-6 md:pt-10 pb-10 flex flex-col gap-6">
          <ScreenHead eyebrow="You">Sign in to keep your record</ScreenHead>
          <p className="type-body text-faded">An account tracks your games, rating and progress.</p>
          <div className="flex flex-col items-start gap-4">
            <PillLink href="/login?redirect=/profile">Sign in</PillLink>
            <TextLink href="/signup?redirect=/profile" arrow="forward">create a free account</TextLink>
          </div>
        </div>
      </NavShell>
    );
  }

  if (!loading && user && needsOnboarding) {
    return (
      <NavShell>
        <div className="mx-auto max-w-measure box-content px-6 pt-6 md:pt-10 pb-10 flex flex-col gap-6">
          <ScreenHead eyebrow="You">One step left</ScreenHead>
          <p className="type-body text-faded">Pick a username before viewing your profile.</p>
          <div>
            <PillLink href="/onboarding">Set up your profile</PillLink>
          </div>
        </div>
      </NavShell>
    );
  }

  if (loading || !user || !profile || !data.loaded) {
    return (
      <NavShell>
        <div className="flex items-center justify-center min-h-[60vh]">
          <Spinner />
        </div>
      </NavShell>
    );
  }

  return (
    <NavShell>
      <ProfileView
        profile={profile}
        eyebrow="You"
        data={data}
        className="pt-6 md:pt-10 pb-10"
        action={<AccountMenu profile={profile} />}
      />
    </NavShell>
  );
}
