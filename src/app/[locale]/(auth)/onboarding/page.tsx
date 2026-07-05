'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { trackEvent } from '@/lib/clarity';
import { ScreenHead } from '@/components/brand/ScreenHead';
import { PillButton } from '@/components/brand/PillButton';
import { inputClass, labelClass } from '@/components/brand/forms';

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
      <ScreenHead eyebrow="Welcome">Pick your name</ScreenHead>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="displayName" className={labelClass}>Display name</label>
          <input
            id="displayName"
            type="text"
            value={displayName}
            onChange={e => setDisplayName(e.target.value)}
            required
            className={inputClass}
            placeholder="how others will see you"
          />
        </div>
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
          <p className="type-label text-faded">Lowercase letters, numbers, hyphens and underscores; at least 3 characters.</p>
        </div>

        {error && <p className="type-label text-coral-deep">{error}</p>}

        <div className="pt-1">
          <PillButton small type="submit" disabled={saving} className="w-full">
            {saving ? 'Saving' : 'Continue'}
          </PillButton>
        </div>
      </form>
    </div>
  );
}
