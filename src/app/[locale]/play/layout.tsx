import type { Metadata } from 'next';

// The lobby, live game sessions, and invite-join pages are private/ephemeral —
// keep all of /play/* out of the index (and out of the sitemap).
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function PlayLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
