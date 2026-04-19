'use client';

import Link from 'next/link';
import { PlusCircle, Globe, Award, HelpCircle, User, LogOut } from 'react-feather';
import { useAuth } from '@/contexts/AuthContext';

interface NavShellProps {
  children: React.ReactNode;
}

/**
 * Shared nav shell matching the Game component's desktop layout.
 * Used by leaderboard, play online, profile, etc.
 */
export function NavShell({ children }: NavShellProps) {
  const { user, profile, signOut } = useAuth();

  return (
    <div className="min-h-dvh min-w-0 bg-zinc-800 flex">
      {/* Nav panel — same as Game.tsx */}
      <nav className="w-56 shrink-0 flex flex-col bg-zinc-900 rounded-2xl border border-zinc-700/50 m-4 p-5">
        <Link href="/" className="text-2xl font-extrabold tracking-tight text-zinc-100 px-2 py-2">
          Wall Go
        </Link>
        <div className="border-t border-zinc-700/40 mx-2 my-3" />
        <Link
          href="/"
          className="flex items-center gap-2.5 text-left px-3 py-2.5 text-base text-zinc-400 hover:text-zinc-200 transition-colors rounded-lg hover:bg-zinc-800/60"
        >
          <PlusCircle size={18} className="opacity-60" /> New game
        </Link>
        <Link
          href="/play"
          className="flex items-center gap-2.5 text-left px-3 py-2.5 text-base text-zinc-400 hover:text-zinc-200 transition-colors rounded-lg hover:bg-zinc-800/60"
        >
          <Globe size={18} className="opacity-60" /> Play online
        </Link>
        <Link
          href="/leaderboard"
          className="flex items-center gap-2.5 text-left px-3 py-2.5 text-base text-zinc-400 hover:text-zinc-200 transition-colors rounded-lg hover:bg-zinc-800/60"
        >
          <Award size={18} className="opacity-60" /> Leaderboard
        </Link>
        <div className="flex-1" />
        {user ? (
          <div className="flex flex-col gap-1 mt-1">
            <Link
              href="/profile"
              className="flex items-center gap-2.5 text-left px-3 py-2.5 text-sm text-zinc-400 hover:text-zinc-200 transition-colors rounded-lg hover:bg-zinc-800/60"
            >
              <User size={16} className="opacity-60" />
              <span className="truncate">{profile?.display_name || profile?.username || 'Profile'}</span>
            </Link>
            <button
              onClick={() => signOut()}
              className="flex items-center gap-2.5 text-left px-3 py-2 text-sm text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer rounded-lg hover:bg-zinc-800/60"
            >
              <LogOut size={16} className="opacity-60" /> Sign out
            </button>
          </div>
        ) : (
          <Link
            href="/login"
            className="flex items-center gap-2.5 text-left px-3 py-2.5 text-sm text-zinc-400 hover:text-zinc-200 transition-colors rounded-lg hover:bg-zinc-800/60"
          >
            <User size={16} className="opacity-60" /> Sign in
          </Link>
        )}
      </nav>

      {/* Content area */}
      <div className="flex-1 min-w-0 overflow-y-auto">
        {children}
      </div>
    </div>
  );
}
