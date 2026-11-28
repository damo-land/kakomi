import { Outlet } from 'react-router-dom';
import { BackLink } from '@/components/brand/BackLink';

// Ported from src/app/(auth)/layout.tsx: auth pages (login/signup/onboarding),
// with a back link (native has no browser chrome to go back). Back goes to the
// previous in-app screen, or to the play screen when there is none.
// The frame starts below the status bar / Dynamic Island (`--top-pad`) and the
// form scrolls inside it, so nothing sits or scrolls under the inset.
export function AuthLayout() {
  return (
    <div className="h-dvh bg-paper flex flex-col overflow-hidden pt-[var(--top-pad)]">
      {/* Top-aligned like every other screen; the back link shares the form
          column's left edge. Back goes to the previous in-app screen, or the
          play screen when there is none. */}
      <div className="flex-1 min-h-0 overflow-y-auto px-6 pt-6 md:pt-10 pb-10">
        <div className="mx-auto max-w-sm flex flex-col gap-8">
          <div>
            <BackLink fallback="/" />
          </div>
          <Outlet />
        </div>
      </div>
    </div>
  );
}
