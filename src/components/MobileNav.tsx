'use client';

import { useState } from 'react';
import { Link, usePathname } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { MenuSheet } from './MenuSheet';

interface MobileNavProps {
  /** In-game: the shell owns the menu sheet (so it can wire new-match/rules). */
  onMenu?: () => void;
}

/**
 * Bottom nav (A8): paper with a hairline top, three lowercase word tabs, the
 * travelling blue dot under the active word, and the ··· menu. No icons.
 */
export function MobileNav({ onMenu }: MobileNavProps) {
  const pathname = usePathname();
  const { user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  const tabClass = (active: boolean) =>
    `relative flex flex-col items-center text-[15px] font-medium pb-4 pt-3 min-w-[48px] transition-colors ${
      active ? 'text-ink' : 'text-faded'
    }`;

  const dot = (
    <span aria-hidden className="absolute left-1/2 -translate-x-1/2 bottom-0 w-1.5 h-1.5 rounded-full bg-prime" />
  );

  const isPlay = pathname === '/' || pathname.startsWith('/play');
  const isRanks = pathname === '/leaderboard';
  const isYou = pathname.startsWith('/profile') || pathname === '/login';

  return (
    <>
      <nav
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
        className="fixed bottom-0 left-0 right-0 z-50 bg-paper border-t border-hair"
      >
        <div className="flex items-center justify-around max-w-md mx-auto px-4">
          <Link href="/" className={tabClass(isPlay)}>
            play
            {isPlay && dot}
          </Link>
          <Link href="/leaderboard" className={tabClass(isRanks)}>
            ranks
            {isRanks && dot}
          </Link>
          <Link href={user ? '/profile' : '/login'} className={tabClass(isYou)}>
            you
            {isYou && dot}
          </Link>
          <button
            onClick={onMenu ?? (() => setMenuOpen(true))}
            aria-label="Menu"
            className="type-num text-[22px] leading-none text-faded hover:text-ink pb-4 pt-3 min-w-[48px] cursor-pointer tracking-wider"
          >
            ···
          </button>
        </div>
      </nav>
      {!onMenu && <MenuSheet open={menuOpen} onClose={() => setMenuOpen(false)} />}
    </>
  );
}
