'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { trackEvent } from '@/lib/clarity';

export default function SignupPage() {
  return (
    <Suspense fallback={<div className="text-ink-4">Loading...</div>}>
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
      setError('Username must be at least 3 characters');
      setLoading(false);
      return;
    }

    const normalizedUsername = username.trim().toLowerCase();

    if (!/^[a-z0-9_-]+$/.test(normalizedUsername)) {
      setError('Username can only contain lowercase letters, numbers, hyphens, and underscores');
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
      <div className="w-full max-w-sm flex flex-col gap-4 text-center">
        <h1 className="text-[28px] leading-[36px] font-serif font-medium tracking-tight text-ink-1">Check your email</h1>
        <p className="text-[15px] leading-[23px] text-ink-1">
          We&apos;ve sent a confirmation link to <span className="text-ink-1">{email}</span>.
          Click the link to activate your account.
        </p>
        <Link href="/login" className="text-[13px] leading-[20px] text-accent hover:text-accent-dim transition-colors">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="w-full max-w-sm flex flex-col gap-6">
      <div className="text-center">
        <h1 className="text-[28px] leading-[36px] font-serif font-medium tracking-tight text-ink-1">Create an account</h1>
        <p className="text-[15px] leading-[23px] text-ink-2 mt-2">Join Kakomi and play online</p>
      </div>

      <button
        onClick={handleGoogleLogin}
        className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-lg bg-surface-raised border border-ink-rule text-ink-1 text-[15px] leading-[23px] font-medium hover:bg-surface-overlay transition-colors cursor-pointer"
      >
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
          <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 01-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" fill="#4285F4"/>
          <path d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 009 18z" fill="#34A853"/>
          <path d="M3.964 10.71A5.41 5.41 0 013.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.997 8.997 0 000 9c0 1.452.348 2.827.957 4.042l3.007-2.332z" fill="#FBBC05"/>
          <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 00.957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z" fill="#EA4335"/>
        </svg>
        Continue with Google
      </button>

      <div className="flex items-center gap-3">
        <div className="flex-1 h-px bg-ink-rule" />
        <span className="text-xs text-ink-4">or</span>
        <div className="flex-1 h-px bg-ink-rule" />
      </div>

      <form onSubmit={handleSignup} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="username" className="text-[13px] leading-[20px] text-ink-2">Username</label>
          <input
            id="username"
            type="text"
            value={username}
            onChange={e => setUsername(e.target.value)}
            required
            className="px-3 py-2.5 rounded-lg bg-surface-base border border-ink-rule text-ink-1 text-[15px] leading-[23px] focus:outline-none focus:border-accent transition-colors"
            placeholder="your-username"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="email" className="text-[13px] leading-[20px] text-ink-2">Email</label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            required
            className="px-3 py-2.5 rounded-lg bg-surface-base border border-ink-rule text-ink-1 text-[15px] leading-[23px] focus:outline-none focus:border-accent transition-colors"
            placeholder="you@example.com"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="password" className="text-[13px] leading-[20px] text-ink-2">Password</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            required
            minLength={6}
            className="px-3 py-2.5 rounded-lg bg-surface-base border border-ink-rule text-ink-1 text-[15px] leading-[23px] focus:outline-none focus:border-accent transition-colors"
            placeholder="At least 6 characters"
          />
        </div>

        {error && (
          <p className="text-sm text-sem-error">{error}</p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="px-4 py-2.5 rounded-lg bg-accent text-surface-void font-semibold text-[15px] leading-[23px] hover:brightness-110 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? 'Creating account...' : 'Create account'}
        </button>

        <p className="text-[12px] leading-[18px] text-ink-3 text-center">
          By creating an account, you agree to our{' '}
          <Link href="/privacy" className="text-accent hover:text-accent-dim transition-colors">privacy policy</Link>.
        </p>
      </form>

      <p className="text-[13px] leading-[20px] text-ink-2 text-center">
        Already have an account?{' '}
        <Link href={`/login?redirect=${encodeURIComponent(redirect)}`} className="text-accent hover:text-accent-dim transition-colors">
          Sign in
        </Link>
      </p>
    </div>
  );
}
