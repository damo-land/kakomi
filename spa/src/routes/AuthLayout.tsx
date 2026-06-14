import { Outlet } from 'react-router-dom';

// Ported from src/app/(auth)/layout.tsx — centers auth pages (login/signup/onboarding).
export function AuthLayout() {
  return (
    <div className="min-h-dvh bg-surface-void flex items-center justify-center p-4">
      <Outlet />
    </div>
  );
}
