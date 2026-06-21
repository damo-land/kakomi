import type { Metadata } from 'next';

// Profiles (own + public) are thin/duplicate-risk and personal — keep
// /profile and /profile/[username] out of the index.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function ProfileLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
