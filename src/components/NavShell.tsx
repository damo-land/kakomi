'use client';

import Link from 'next/link';
import { PlusCircle, Globe, Award, User, LogOut, Heart } from 'react-feather';
import { useAuth } from '@/contexts/AuthContext';
import { MobileNav } from './MobileNav';

interface NavShellProps {
  children: React.ReactNode;
}

/**
 * Shared nav shell. Desktop: sidebar. Mobile: bottom nav pill.
 */
export function NavShell({ children }: NavShellProps) {
  const { user, profile, signOut } = useAuth();

  return (
    <div className="h-dvh min-w-0 bg-surface-base flex overflow-hidden">
      {/* Desktop sidebar — hidden on mobile */}
      <nav className="hidden md:flex w-56 shrink-0 flex-col bg-surface-void rounded-2xl border border-ink-rule m-4 p-5">
        <Link href="/" className="flex items-center gap-3 px-2 py-2">
          <span className="font-serif text-accent text-4xl leading-none">囲</span>
          <div className="flex flex-col">
            <span className="font-serif text-ink-1 text-xl font-medium tracking-tight leading-tight">Kakomi</span>
            <span className="text-[11px] text-ink-3 tracking-wide">Wall Go, online.</span>
          </div>
        </Link>
        <div className="border-t border-ink-rule mx-2 my-3" />
        <Link
          href="/?new"
          className="flex items-center gap-2.5 text-left px-3 py-2.5 text-base text-ink-3 hover:text-ink-1 transition-colors rounded-lg hover:bg-surface-raised"
        >
          <PlusCircle size={18} className="opacity-60" /> New game
        </Link>
        <Link
          href="/play"
          className="flex items-center gap-2.5 text-left px-3 py-2.5 text-base text-ink-3 hover:text-ink-1 transition-colors rounded-lg hover:bg-surface-raised"
        >
          <Globe size={18} className="opacity-60" /> Play online
        </Link>
        <Link
          href="/leaderboard"
          className="flex items-center gap-2.5 text-left px-3 py-2.5 text-base text-ink-3 hover:text-ink-1 transition-colors rounded-lg hover:bg-surface-raised"
        >
          <Award size={18} className="opacity-60" /> Leaderboard
        </Link>
        <Link
          href="/about"
          className="flex items-center gap-2.5 text-left px-3 py-2.5 text-base text-ink-3 hover:text-ink-1 transition-colors rounded-lg hover:bg-surface-raised"
        >
          <Heart size={18} className="opacity-60" /> About
        </Link>
        <div className="flex-1" />
        {user ? (
          <div className="flex flex-col gap-1 mt-1">
            <Link
              href="/profile"
              className="flex items-center gap-2.5 text-left px-3 py-2.5 text-sm text-ink-3 hover:text-ink-1 transition-colors rounded-lg hover:bg-surface-raised"
            >
              <User size={16} className="opacity-60" />
              <span className="truncate">{profile?.display_name || profile?.username || 'Profile'}</span>
            </Link>
            <button
              onClick={() => signOut()}
              className="flex items-center gap-2.5 text-left px-3 py-2 text-sm text-ink-4 hover:text-ink-2 transition-colors cursor-pointer rounded-lg hover:bg-surface-raised"
            >
              <LogOut size={16} className="opacity-60" /> Sign out
            </button>
          </div>
        ) : (
          <Link
            href="/login"
            className="flex items-center gap-2.5 text-left px-3 py-2.5 text-sm text-ink-3 hover:text-ink-1 transition-colors rounded-lg hover:bg-surface-raised"
          >
            <User size={16} className="opacity-60" /> Sign in
          </Link>
        )}
      </nav>

      {/* Content area — extra bottom padding on mobile for nav */}
      <div className="flex-1 min-w-0 overflow-y-auto pb-20 md:pb-0">
        {children}
      </div>

      {/* Mobile bottom nav — hidden on desktop */}
      <div className="md:hidden">
        <MobileNav />
      </div>
    </div>
  );
}
