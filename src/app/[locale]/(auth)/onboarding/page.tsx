'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { trackEvent } from '@/lib/clarity';

export default function OnboardingPage() {
  const { user, loading, needsOnboarding, refreshProfile } = useAuth();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const prefilled = useRef(false);
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  // Pre-fill display name from Google profile once user is available
  useEffect(() => {
    if (user && !prefilled.current) {
      prefilled.current = true;
      const googleName = user.user_metadata?.full_name || user.user_metadata?.name || '';
      if (googleName) queueMicrotask(() => setDisplayName(googleName));
    }
  }, [user]);

  // Redirect away if not authenticated or already has profile
  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace('/login');
    } else if (!needsOnboarding) {
      router.replace('/');
    }
  }, [loading, user, needsOnboarding, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setSaving(true);

    const trimmedUsername = username.trim().toLowerCase();

    if (trimmedUsername.length < 3) {
      setError('Username must be at least 3 characters');
      setSaving(false);
      return;
    }

    if (!/^[a-z0-9_-]+$/.test(trimmedUsername)) {
      setError('Username can only contain lowercase letters, numbers, hyphens, and underscores');
      setSaving(false);
      return;
    }

    if (!displayName.trim()) {
      setError('Display name is required');
      setSaving(false);
      return;
    }

    // Check if username is taken
    const { data: existing } = await supabase
      .from('profiles')
      .select('id')
      .eq('username', trimmedUsername)
      .single();

    if (existing && existing.id !== user.id) {
      setError('Username is already taken');
      setSaving(false);
      return;
    }

    const { error: upsertError } = await supabase
      .from('profiles')
      .upsert({
        id: user.id,
        username: trimmedUsername,
        display_name: displayName.trim(),
      });

    if (upsertError) {
      if (upsertError.message.includes('unique') || upsertError.message.includes('duplicate')) {
        setError('Username is already taken');
      } else {
        setError(upsertError.message);
      }
      setSaving(false);
      return;
    }

    trackEvent('onboarding_complete');
    await refreshProfile();
    router.replace('/');
  };

  // Show nothing while auth is loading to prevent flashing
  if (loading || !user || !needsOnboarding) {
    return null;
  }

  return (
    <div className="w-full max-w-sm flex flex-col gap-6">
      <div className="text-center">
        <h1 className="text-[28px] leading-[36px] font-serif font-medium tracking-tight text-ink-1">Welcome to Kakomi</h1>
        <p className="text-[15px] leading-[23px] text-ink-2 mt-2">Set up your profile to get started</p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="displayName" className="text-[13px] leading-[20px] text-ink-2">Display name</label>
          <input
            id="displayName"
            type="text"
            value={displayName}
            onChange={e => setDisplayName(e.target.value)}
            required
            className="px-3 py-2.5 rounded-lg bg-surface-base border border-ink-rule text-ink-1 text-[15px] leading-[23px] focus:outline-none focus:border-accent transition-colors"
            placeholder="How others will see you"
          />
        </div>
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
          <p className="text-xs text-ink-4">Lowercase letters, numbers, hyphens, underscores. Min 3 characters.</p>
        </div>

        {error && (
          <p className="text-sm text-sem-error">{error}</p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2.5 rounded-lg bg-accent text-surface-void font-semibold text-[15px] leading-[23px] hover:brightness-110 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {saving ? 'Saving...' : 'Continue'}
        </button>
      </form>
    </div>
  );
}
