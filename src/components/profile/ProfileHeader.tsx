'use client';

import { useLocale } from 'next-intl';
import { LOCALE_META } from '@/i18n/locales';
import type { Locale } from '@/i18n/routing';
import type { ReactNode } from 'react';
import type { Profile } from '@/lib/supabase/types';
import { ScreenHead } from '@/components/brand/ScreenHead';

/** Handles the app makes up at sign-up (`player_9a6d9d10`) are noise, so they stay hidden (D4). */
const AUTO_HANDLE = /^player_[0-9a-f]{8}$/;

/** Header block for every profile: eyebrow, the name as the headline, then
 *  the avatar with the handle and the join month. `action` sits at the right
 *  of the eyebrow row (your own profile's account menu), never over the name. */
export function ProfileHeader({ profile, eyebrow, action }: { profile: Profile; eyebrow: string; action?: ReactNode }) {
  const dateLocale = LOCALE_META[useLocale() as Locale].dateLocale;
  const name = profile.display_name || profile.username;
  const showHandle = !AUTO_HANDLE.test(profile.username);
  const joined = new Date(profile.created_at).toLocaleDateString(dateLocale, { month: 'long', year: 'numeric' });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col">
        <div className="flex items-center justify-between gap-4 min-h-6 mb-1">
          <p className="type-micro text-faded">{eyebrow}</p>
          {action}
        </div>
        <ScreenHead>
          <span className="break-words">{name}</span>
        </ScreenHead>
      </div>

      <div className="flex items-center gap-4 min-w-0">
        {/* Avatar: an ink dot with the initial in paper */}
        <div className="w-12 h-12 rounded-full bg-ink text-paper flex items-center justify-center font-display font-semibold text-xl shrink-0">
          {name.charAt(0).toUpperCase()}
        </div>
        <p className="type-label text-faded min-w-0 break-words">
          {showHandle && <>@{profile.username} · </>}joined {joined}
        </p>
      </div>
    </div>
  );
}
