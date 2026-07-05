'use client';

import { useRouter } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { Sheet } from './brand/Sheet';

/**
 * The ··· menu (A4): screen-level secondary destinations collapse into an
 * ellipsis opening a small sheet of editorial rows.
 */
export function MenuSheet({
  open,
  onClose,
  onNewMatch,
}: {
  open: boolean;
  onClose: () => void;
  /** Present in-game: opens the new match sheet. */
  onNewMatch?: () => void;
}) {
  const router = useRouter();
  const { user, signOut } = useAuth();

  const rowClass =
    'w-full text-left type-body text-ink py-3.5 border-b border-hair last:border-b-0 cursor-pointer hover:text-faded transition-colors';

  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  return (
    <Sheet open={open} onClose={onClose} ariaLabel="Menu">
      <nav className="flex flex-col">
        {onNewMatch && (
          <button className={rowClass} onClick={() => { onClose(); onNewMatch(); }}>
            start a new match
          </button>
        )}
        <button className={rowClass} onClick={() => go('/rules')}>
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
  );
}
