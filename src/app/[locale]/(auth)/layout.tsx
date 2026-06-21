import type { Metadata } from 'next';

// Auth flows are not content — keep login/signup/onboarding out of the index.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-surface-void flex items-center justify-center p-4">
      {children}
    </div>
  );
}
