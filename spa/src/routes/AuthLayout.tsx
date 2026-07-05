import { Outlet, useNavigate } from 'react-router-dom';

// Ported from src/app/(auth)/layout.tsx — centers auth pages (login/signup/onboarding),
// with a back link (native has no browser chrome to go back).
export function AuthLayout() {
  const navigate = useNavigate();
  return (
    <div className="min-h-dvh bg-paper flex items-center justify-center p-6">
      <button
        onClick={() => navigate('/')}
        aria-label="Back"
        className="group absolute left-6 text-link type-label text-faded hover:text-ink transition-colors cursor-pointer"
        style={{ top: 'calc(1.25rem + env(safe-area-inset-top))' }}
      >
        <span className="inline-block transition-transform duration-[250ms] group-hover:-translate-x-[5px]">← </span>
        back
      </button>
      <Outlet />
    </div>
  );
}
