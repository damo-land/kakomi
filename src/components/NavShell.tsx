'use client';

import { useState } from 'react';
import { Link, usePathname } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { MobileNav } from './MobileNav';
import { MenuSheet } from './MenuSheet';
import { Wordmark } from './brand/Wordmark';

interface NavShellProps {
  children: React.ReactNode;
}

/**
 * Shared shell. Desktop: hairline header with word links and the travelling
 * dot. Mobile: the bottom word bar. No icons anywhere (A4).
 */
export function NavShell({ children }: NavShellProps) {
  const { user } = useAuth();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  const isPlay = pathname === '/' || pathname.startsWith('/play');
  const isRanks = pathname === '/leaderboard';
  const isYou = pathname.startsWith('/profile') || pathname === '/login';

  const linkClass = (active: boolean) =>
    `relative text-[15px] font-medium transition-colors pb-2 ${
      active ? 'text-ink' : 'text-faded hover:text-ink'
    }`;
  const dot = (
    <span aria-hidden className="absolute left-1/2 -translate-x-1/2 bottom-0 w-1.5 h-1.5 rounded-full bg-prime" />
  );

  return (
    <div className="h-dvh min-w-0 bg-paper flex flex-col overflow-hidden">
      {/* Desktop header — hidden on mobile */}
      <header className="hidden md:flex items-baseline gap-7 px-6 py-4 border-b border-hair shrink-0">
        <Link href="/" aria-label="kakomi home">
          <Wordmark size={22} />
        </Link>
        <nav className="ml-auto flex items-baseline gap-6">
          <Link href="/" className={linkClass(isPlay)}>
            play
            {isPlay && dot}
          </Link>
          <Link href="/leaderboard" className={linkClass(isRanks)}>
            ranks
            {isRanks && dot}
          </Link>
          <Link href={user ? '/profile' : '/login'} className={linkClass(isYou)}>
            you
            {isYou && dot}
          </Link>
          <button
            onClick={() => setMenuOpen(true)}
            aria-label="Menu"
            className="type-num text-[22px] leading-none text-faded hover:text-ink transition-colors cursor-pointer tracking-wider"
          >
            ···
          </button>
        </nav>
      </header>

      {/* Content area — extra bottom padding on mobile for nav */}
      <div className="flex-1 min-w-0 overflow-y-auto pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-0">
        {children}
      </div>

      {/* Mobile bottom nav — hidden on desktop */}
      <div className="md:hidden">
        <MobileNav />
      </div>

      <MenuSheet open={menuOpen} onClose={() => setMenuOpen(false)} />
    </div>
  );
}
