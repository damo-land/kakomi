'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { trackEvent } from '@/lib/clarity';
import { ScreenHead } from '@/components/brand/ScreenHead';
import { PillButton } from '@/components/brand/PillButton';
import { TextLink } from '@/components/brand/TextLink';
import { Spinner } from '@/components/Spinner';
import { GoogleButton, inputClass, labelClass } from '@/components/brand/forms';

export default function SignupPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <SignupForm />
    </Suspense>
  );
}

function SignupForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const searchParams = useSearchParams();
  const redirect = searchParams.get('redirect') || '/';

  const supabase = createClient();

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    if (username.length < 3) {
      setError('Usernames need at least 3 characters.');
      setLoading(false);
      return;
    }

    const normalizedUsername = username.trim().toLowerCase();

    if (!/^[a-z0-9_-]+$/.test(normalizedUsername)) {
      setError('Usernames take lowercase letters, numbers, hyphens and underscores.');
      setLoading(false);
      return;
    }

    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { username: normalizedUsername, display_name: normalizedUsername },
        emailRedirectTo: `${window.location.origin}/callback?redirect=${encodeURIComponent(redirect)}`,
      },
    });

    if (error) {
      setError(error.message);
      setLoading(false);
    } else {
      trackEvent('sign_up');
      setSuccess(true);
      setLoading(false);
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

  if (success) {
    return (
      <div className="w-full max-w-sm flex flex-col gap-5">
        <ScreenHead eyebrow="One more step">Check your email</ScreenHead>
        <p className="type-body text-faded">
          A confirmation link is on its way to <span className="text-ink">{email}</span>.
          Click it and your account is live.
        </p>
        <div>
          <TextLink href="/login" arrow="back">back to sign in</TextLink>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-sm flex flex-col gap-6">
      <ScreenHead eyebrow="Sign up">Join in</ScreenHead>

      <GoogleButton onClick={handleGoogleLogin} label="Continue with Google" />

      <div className="flex items-center gap-3">
        <div className="flex-1 h-px bg-hair" />
        <span className="type-label text-faded">or</span>
        <div className="flex-1 h-px bg-hair" />
      </div>

      <form onSubmit={handleSignup} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="username" className={labelClass}>Username</label>
          <input
            id="username"
            type="text"
            value={username}
            onChange={e => setUsername(e.target.value)}
            required
            className={inputClass}
            placeholder="your-username"
          />
        </div>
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
            minLength={6}
            className={inputClass}
            placeholder="at least 6 characters"
          />
        </div>

        {error && <p className="type-label text-coral-deep">{error}</p>}

        <div className="pt-1">
          <PillButton small type="submit" disabled={loading} className="w-full">
            {loading ? 'Creating your account' : 'Create the account'}
          </PillButton>
        </div>

        <p className="type-label text-faded">
          Creating an account accepts the{' '}
          <TextLink href="/privacy">privacy policy</TextLink>.
        </p>
      </form>

      <p className="type-label text-faded">
        Already have an account?{' '}
        <TextLink href={`/login?redirect=${encodeURIComponent(redirect)}`}>sign in</TextLink>
      </p>
    </div>
  );
}
