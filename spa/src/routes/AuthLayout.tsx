import { Outlet, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'react-feather';

// Ported from src/app/(auth)/layout.tsx — centers auth pages (login/signup/onboarding),
// with a back button (native has no browser chrome to go back).
export function AuthLayout() {
  const navigate = useNavigate();
  return (
    <div className="min-h-dvh bg-surface-void flex items-center justify-center p-4">
      <button
        onClick={() => navigate('/')}
        aria-label="Back"
        className="absolute left-4 flex items-center gap-1.5 text-[13px] text-ink-3 hover:text-ink-1 transition-colors cursor-pointer"
        style={{ top: 'calc(1rem + env(safe-area-inset-top))' }}
      >
        <ArrowLeft size={18} /> Back
      </button>
      <Outlet />
    </div>
  );
}
