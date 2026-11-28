'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { ScreenHead } from '@/components/brand/ScreenHead';
import { PillButton } from '@/components/brand/PillButton';
import { TextLink } from '@/components/brand/TextLink';
import { Spinner } from '@/components/Spinner';
import { GoogleButton, inputClass, labelClass } from '@/components/brand/forms';

export default function LoginPage() {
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

  const handleGoogleLogin = async () => {
    setError(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/callback?redirect=${encodeURIComponent(redirect)}`,
      },
    });
    if (error) setError(error.message);
  };

  return (
    <div className="w-full max-w-sm flex flex-col gap-6">
      <ScreenHead eyebrow="Sign in">Welcome back</ScreenHead>

      <GoogleButton onClick={handleGoogleLogin} label="Continue with Google" />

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
