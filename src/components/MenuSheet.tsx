'use client';

import { useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { Sheet } from './brand/Sheet';
import { RulesPanel } from './RulesPanel';

/**
 * The ··· menu (A4): screen-level secondary destinations collapse into an
 * ellipsis opening a small sheet of editorial rows.
 */
export function MenuSheet({
  open,
  onClose,
  onNewMatch,
  onRules,
}: {
  open: boolean;
  onClose: () => void;
  /** Present in-game: opens the new match sheet. */
  onNewMatch?: () => void;
  /** Present in-game: opens the rules sheet. */
  onRules?: () => void;
}) {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const [rulesOpen, setRulesOpen] = useState(false);

  const rowClass =
    'w-full text-left type-body text-ink py-3.5 border-b border-hair last:border-b-0 cursor-pointer hover:text-faded transition-colors';

  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  // Two sheets can't swap in the same tick (A8): close the menu, then open
  // the rules sheet after the exit spring.
  const openRules = () => {
    onClose();
    if (onRules) {
      onRules();
    } else {
      setTimeout(() => setRulesOpen(true), 300);
    }
  };

  return (
    <>
      <Sheet open={open} onClose={onClose} ariaLabel="Menu">
        <nav className="flex flex-col">
          {onNewMatch && (
            <button className={rowClass} onClick={() => { onClose(); onNewMatch(); }}>
              start a new match
            </button>
          )}
          <button className={rowClass} onClick={openRules}>
            how wall go works
          </button>
          <button className={rowClass} onClick={() => go('/about')}>
            about kakomi
          </button>
          <button className={rowClass} onClick={() => go('/privacy')}>
            privacy
          </button>
          {user ? (
            <button className={rowClass} onClick={() => { onClose(); signOut(); }}>
              sign out
            </button>
          ) : (
            <button className={rowClass} onClick={() => go('/login')}>
              sign in
            </button>
          )}
        </nav>
      </Sheet>
      {!onRules && <RulesPanel open={rulesOpen} onClose={() => setRulesOpen(false)} />}
    </>
  );
}
