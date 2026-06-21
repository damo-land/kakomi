'use client';

import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { Award, User, Heart, Plus } from 'react-feather';

interface MobileNavProps {
  onNewGame?: () => void;
  onRules?: () => void;
}

const tabClass = (active: boolean) =>
  `flex flex-col items-center gap-1 min-w-[48px] py-2 transition-colors ${
    active ? 'text-ink-1' : 'text-ink-3'
  }`;

export function MobileNav({ onNewGame, onRules }: MobileNavProps) {
  const pathname = usePathname();
  const t = useTranslations('nav.mobile');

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
    <nav
      style={{ bottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}
      className="fixed left-4 right-4 z-50 flex items-end justify-around px-4 pt-2 pb-2 rounded-2xl bg-surface-void/95 backdrop-blur-md border border-ink-rule shadow-xl shadow-black/40"
    >
      {/* Ranks */}
      <Link href="/leaderboard" className={tabClass(pathname === '/leaderboard')}>
        <Award size={20} strokeWidth={1.8} />
        <span className="text-[10px] font-medium">{t('ranks')}</span>
      </Link>

      {/* Rules (when in game) or About (elsewhere) */}
      {onRules ? (
        <button onClick={onRules} className={tabClass(false)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="12" cy="12" r="10" />
            <path d="M12 16v-4M12 8h.01" />
          </svg>
          <span className="text-[10px] font-medium">{t('rules')}</span>
        </button>
      ) : (
        <Link href="/about" className={tabClass(pathname === '/about')}>
          <Heart size={20} strokeWidth={1.8} />
          <span className="text-[10px] font-medium">{t('about')}</span>
        </Link>
      )}

      {/* New — elevated center button */}
      {newGameEl}

      {/* Profile */}
      <Link href="/profile" className={tabClass(pathname === '/profile' || pathname.startsWith('/profile/'))}>
        <User size={20} strokeWidth={1.8} />
        <span className="text-[10px] font-medium">{t('profile')}</span>
      </Link>

      {/* Home / Play */}
      <Link href="/" className={tabClass(pathname === '/')}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <circle cx="9" cy="9" r="2" />
          <circle cx="15" cy="15" r="2" />
        </svg>
        <span className="text-[10px] font-medium">{t('play')}</span>
      </Link>
    </nav>
  );
}
