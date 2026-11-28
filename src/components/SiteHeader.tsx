'use client';

import type { MouseEvent, ReactNode } from 'react';
import { Link, usePathname } from '@/i18n/navigation';
import { activeTab } from '@/lib/nav';
import { AppPagesMenu } from './AppPagesMenu';
import { Wordmark } from './brand/Wordmark';

/**
 * The desktop header, shared by NavShell and Game: the wordmark, then on the
 * right the three word tabs and the `···` for the app's pages (rules, about,
 * privacy), exactly like the phone's tab bar, with the travelling dot under
 * the active one. `extra` sits next
 * to the wordmark (Game's connection dot). No icons (A4).
 * `onNavigate`, when given, takes over every link (an online match asks
 * before leaving, since leaving starts the forfeit countdown).
 */
export function SiteHeader({ extra, onNavigate }: { extra?: ReactNode; onNavigate?: (href: string) => void }) {
  const pathname = usePathname();
  const tab = activeTab(pathname);
  const guard = (href: string) =>
    onNavigate ? (e: MouseEvent) => { e.preventDefault(); onNavigate(href); } : undefined;

  const linkClass = (active: boolean) =>
    `relative text-base font-medium transition-colors pb-2 ${
      active ? 'text-ink' : 'text-faded hover:text-ink'
    }`;
  const dot = (
    <span aria-hidden className="absolute left-1/2 -translate-x-1/2 bottom-0 w-1.5 h-1.5 rounded-full bg-prime" />
  );

  return (
    <header className="border-b border-hair shrink-0">
      {/* Inside the page container, so the wordmark and tabs line up with the
          content below (DESIGN.md A8). */}
      <div className="mx-auto max-w-page px-6 py-4 flex items-baseline gap-7">
      <Link href="/" aria-label="kakomi home" onClick={guard('/')}>
        <Wordmark size={22} />
      </Link>
      {extra}
      <nav className="ml-auto flex items-baseline gap-6">
        <Link href="/" className={linkClass(tab === 'play')} onClick={guard('/')}>
          play
          {tab === 'play' && dot}
        </Link>
        <Link href="/leaderboard" className={linkClass(tab === 'ranks')} onClick={guard('/leaderboard')}>
          ranks
          {tab === 'ranks' && dot}
        </Link>
        <Link href="/profile" className={linkClass(tab === 'you')} onClick={guard('/profile')}>
          you
          {tab === 'you' && dot}
        </Link>
        <AppPagesMenu variant="dropdown" className={linkClass(tab === 'more')} active={tab === 'more'} dot={dot} onNavigate={onNavigate} />
      </nav>
      </div>
    </header>
  );
}
