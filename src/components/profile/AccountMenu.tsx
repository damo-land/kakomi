'use client';

import { useState } from 'react';
import type { Profile } from '@/lib/supabase/types';
import { Sheet } from '@/components/brand/Sheet';
import { AccountSection } from './AccountSection';

/**
 * The account menu at the top of your own profile (DESIGN.md A4: screen-level
 * secondary options collapse into the `···`). It holds only the account
 * actions: edit name, sign out, delete. The trigger is ink and full size with
 * a 44px tap area, so it reads at a glance.
 */
export function AccountMenu({ profile }: { profile: Profile }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Your account"
        aria-haspopup="dialog"
        className="type-num text-[28px] leading-none tracking-wider text-ink hover:text-faded transition-colors cursor-pointer min-w-11 min-h-11 -my-3 -mr-2 px-2 flex items-center justify-center"
      >
        ···
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} ariaLabel="Your account" title="Your account">
        <AccountSection profile={profile} />
      </Sheet>
    </>
  );
}
