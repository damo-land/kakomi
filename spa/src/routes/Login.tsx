import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { ScreenHead } from '@/components/brand/ScreenHead';
import { PillButton } from '@/components/brand/PillButton';
import { TextLink } from '@/components/brand/TextLink';
import { Spinner } from '@/components/Spinner';
import { GoogleButton, inputClass, labelClass } from '@/components/brand/forms';
import { signInWithProvider, APPLE_SIGNIN_ENABLED } from '../lib/auth';

export function Login() {
  return (
    <Suspense fallback={<Spinner />}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const searchParams = useSearchParams();
  const redirect = searchParams.get('redirect') || '/';

  const supabase = createClient();

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setError(error.message);
      setLoading(false);
    } else {
      window.location.href = redirect;
    }
  };

  const handleOAuth = async (provider: 'google' | 'apple') => {
    setError(null);
    try {
      await signInWithProvider(provider, redirect);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That sign-in did not work. Try again.');
    }
  };

  return (
    <div className="w-full max-w-sm flex flex-col gap-6">
      <ScreenHead eyebrow="Sign in">Welcome back</ScreenHead>

      <div className="flex flex-col gap-3">
        <GoogleButton onClick={() => handleOAuth('google')} label="Continue with Google" />

        {APPLE_SIGNIN_ENABLED && (
          <button
            onClick={() => handleOAuth('apple')}
            className="w-full flex items-center justify-center gap-3 h-12 rounded-full bg-ink text-paper text-base font-medium transition-transform duration-[120ms] active:scale-[0.97] cursor-pointer"
          >
            <svg width="16" height="18" viewBox="0 0 16 18" fill="currentColor" aria-hidden>
              <path d="M13.07 9.5c-.02-2.02 1.65-2.99 1.72-3.04-.94-1.37-2.4-1.56-2.92-1.58-1.24-.13-2.42.73-3.05.73-.63 0-1.6-.71-2.63-.69-1.35.02-2.6.79-3.3 2-1.4 2.43-.36 6.03 1.01 8 .67.97 1.47 2.05 2.51 2.01 1.01-.04 1.39-.65 2.61-.65 1.22 0 1.56.65 2.63.63 1.09-.02 1.78-.99 2.45-1.96.77-1.12 1.09-2.21 1.11-2.27-.02-.01-2.13-.82-2.15-3.24zM11.07 3.5c.56-.68.94-1.62.83-2.56-.81.03-1.79.54-2.37 1.22-.52.6-.98 1.56-.86 2.48.9.07 1.83-.46 2.4-1.14z"/>
            </svg>
            Continue with Apple
          </button>
        )}
      </div>

      <div className="flex items-center gap-3">
        <div className="flex-1 h-px bg-hair" />
        <span className="type-label text-faded">or</span>
        <div className="flex-1 h-px bg-hair" />
      </div>

      <form onSubmit={handleEmailLogin} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="email" className={labelClass}>Email</label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            required
            className={inputClass}
            placeholder="you@example.com"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="password" className={labelClass}>Password</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            required
            className={inputClass}
            placeholder="your password"
          />
        </div>

        {error && <p className="type-label text-coral-deep">{error}</p>}

        <div className="pt-1">
          <PillButton type="submit" disabled={loading} className="w-full">
            {loading ? 'Signing in' : 'Sign in'}
          </PillButton>
        </div>
      </form>

      <p className="type-label text-faded">
        New here?{' '}
        <TextLink href={`/signup?redirect=${encodeURIComponent(redirect)}`}>
          create an account
        </TextLink>
      </p>
      <div>
        <TextLink href="/privacy" arrow="forward" className="type-label text-faded hover:text-ink">privacy</TextLink>
      </div>
    </div>
  );
}
