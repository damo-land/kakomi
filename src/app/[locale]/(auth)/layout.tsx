import type { Metadata } from 'next';
import { BackLink } from '@/components/brand/BackLink';

// Auth flows are not content: keep login/signup/onboarding out of the index.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    // Starts below the status bar / Dynamic Island (`--top-pad`); the form
    // scrolls inside, so nothing sits or scrolls under the inset.
    <div className="h-dvh bg-paper flex flex-col overflow-hidden pt-[var(--top-pad)]">
      {/* Top-aligned like every other screen; the back link shares the form
          column's left edge. Back goes to the previous in-app screen, or the
          play screen when there is none. */}
      <div className="flex-1 min-h-0 overflow-y-auto px-6 pt-6 md:pt-10 pb-10">
        <div className="mx-auto max-w-sm flex flex-col gap-8">
          <div>
            <BackLink fallback="/" />
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
