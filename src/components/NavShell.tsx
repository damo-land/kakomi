'use client';

import { MobileNav } from './MobileNav';
import { SiteHeader } from './SiteHeader';
import { BackLink } from './brand/BackLink';

interface NavShellProps {
  children: React.ReactNode;
  /** Pushed screens: shows `← back` above the content. The value is the
   *  fallback route when there is no in-app history to go back to. */
  back?: string;
}

/**
 * Shared shell. Desktop: hairline header with word links and the travelling
 * dot. Mobile: the bottom word bar. No icons anywhere (A4).
 *
 * Every text screen uses the same reading column (`max-w-measure`, content
 * box, 24px padding), so the back link and the content share a left edge.
 *
 * The outer box clears the status bar / Dynamic Island on mobile (`--top-pad`)
 * and content scrolls inside it, so nothing scrolls under the inset.
 */
export function NavShell({ children, back }: NavShellProps) {
  return (
    <div className="h-dvh min-w-0 bg-paper flex flex-col overflow-hidden pt-[var(--top-pad)] md:pt-[env(safe-area-inset-top,0px)]">
      {/* Desktop header, hidden on mobile */}
      <div className="hidden md:block">
        <SiteHeader />
      </div>

      {/* Content area, extra bottom padding on mobile for nav */}
      <div className="flex-1 min-w-0 overflow-y-auto pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-0">
        {back && (
          <div className="mx-auto max-w-measure box-content px-6 pt-6 md:pt-10">
            <BackLink fallback={back} />
          </div>
        )}
        {children}
      </div>

      {/* Mobile bottom nav, hidden on desktop */}
      <div className="md:hidden">
        <MobileNav />
      </div>
    </div>
  );
}
