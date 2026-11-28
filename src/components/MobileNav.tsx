'use client';

import type { MouseEvent } from 'react';
import { Link, usePathname } from '@/i18n/navigation';
import { activeTab } from '@/lib/nav';
import { AppPagesMenu } from './AppPagesMenu';

/**
 * Bottom nav (A8): paper with a hairline top, three lowercase word tabs, the
 * `···` for the app's own pages (rules, about, privacy: the same list as the
 * desktop header, on every screen), and the travelling blue dot under the
 * active one. No icons.
 * `onNavigate`, when given, takes over the tabs (an online match asks before
 * leaving, since leaving starts the forfeit countdown).
 */
export function MobileNav({ onNavigate }: { onNavigate?: (href: string) => void } = {}) {
  const tab = activeTab(usePathname());
  const guard = (href: string) =>
    onNavigate ? (e: MouseEvent) => { e.preventDefault(); onNavigate(href); } : undefined;

  const tabClass = (active: boolean) =>
    `relative flex flex-col items-center text-base font-medium pb-4 pt-3 min-w-[48px] transition-colors ${
      active ? 'text-ink' : 'text-faded'
    }`;

  const dot = (
    <span aria-hidden className="absolute left-1/2 -translate-x-1/2 bottom-0 w-1.5 h-1.5 rounded-full bg-prime" />
  );

  return (
    <nav
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      className="fixed bottom-0 left-0 right-0 z-50 bg-paper border-t border-hair"
    >
      <div className="flex items-center justify-around max-w-md mx-auto px-4">
        <Link href="/" className={tabClass(tab === 'play')} onClick={guard('/')}>
          play
          {tab === 'play' && dot}
        </Link>
        <Link href="/leaderboard" className={tabClass(tab === 'ranks')} onClick={guard('/leaderboard')}>
          ranks
          {tab === 'ranks' && dot}
        </Link>
        <Link href="/profile" className={tabClass(tab === 'you')} onClick={guard('/profile')}>
          you
          {tab === 'you' && dot}
        </Link>
        <AppPagesMenu variant="sheet" className={tabClass(tab === 'more')} active={tab === 'more'} dot={dot} onNavigate={onNavigate} />
      </div>
    </nav>
  );
}
