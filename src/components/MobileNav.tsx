'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Globe, Award, User, Plus } from 'react-feather';

interface MobileNavProps {
  onNewGame?: () => void;
}

const tabClass = (active: boolean) =>
  `flex flex-col items-center gap-1 min-w-[48px] py-2 transition-colors ${
    active ? 'text-ink-1' : 'text-ink-3'
  }`;

export function MobileNav({ onNewGame }: MobileNavProps) {
  const pathname = usePathname();

  const newGameEl = onNewGame ? (
    <button
      onClick={onNewGame}
      className="relative -mt-6 flex items-center justify-center w-14 h-14 rounded-full bg-accent shadow-lg shadow-accent/25 cursor-pointer active:scale-95 transition-transform"
    >
      <Plus size={26} strokeWidth={2.5} className="text-surface-void" />
    </button>
  ) : (
    <Link
      href="/?new"
      className="relative -mt-6 flex items-center justify-center w-14 h-14 rounded-full bg-accent shadow-lg shadow-accent/25 active:scale-95 transition-transform"
    >
      <Plus size={26} strokeWidth={2.5} className="text-surface-void" />
    </Link>
  );

  return (
    <nav className="fixed bottom-4 left-4 right-4 z-50 flex items-end justify-around px-3 pt-2 pb-2 rounded-2xl bg-surface-void/95 backdrop-blur-md border border-ink-rule shadow-xl shadow-black/40">
      {/* Online */}
      <Link href="/play" className={tabClass(pathname === '/play' || pathname.startsWith('/play/'))}>
        <Globe size={20} strokeWidth={1.8} />
        <span className="text-[10px] font-medium">Online</span>
      </Link>

      {/* Ranks */}
      <Link href="/leaderboard" className={tabClass(pathname === '/leaderboard')}>
        <Award size={20} strokeWidth={1.8} />
        <span className="text-[10px] font-medium">Ranks</span>
      </Link>

      {/* New — elevated center button */}
      {newGameEl}

      {/* About */}
      <Link href="/about" className={tabClass(pathname === '/about')}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="16" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12.01" y2="8" />
        </svg>
        <span className="text-[10px] font-medium">About</span>
      </Link>

      {/* Profile */}
      <Link href="/profile" className={tabClass(pathname === '/profile' || pathname.startsWith('/profile/'))}>
        <User size={20} strokeWidth={1.8} />
        <span className="text-[10px] font-medium">Profile</span>
      </Link>
    </nav>
  );
}
