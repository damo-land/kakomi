'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

export default function OnboardingPage() {
  const { user, loading, needsOnboarding, refreshProfile } = useAuth();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [prefilled, setPrefilled] = useState(false);
  const router = useRouter();
  const supabase = createClient();

  // Pre-fill display name from Google profile once user is available
  useEffect(() => {
    if (user && !prefilled) {
      const googleName = user.user_metadata?.full_name || user.user_metadata?.name || '';
      if (googleName) setDisplayName(googleName);
      setPrefilled(true);
    }
  }, [user, prefilled]);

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
        <h1 className="text-2xl font-extrabold tracking-tight text-zinc-100">Welcome to Wall Go</h1>
        <p className="text-sm text-zinc-500 mt-2">Set up your profile to get started</p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="displayName" className="text-sm text-zinc-400">Display name</label>
          <input
            id="displayName"
            type="text"
            value={displayName}
            onChange={e => setDisplayName(e.target.value)}
            required
            className="px-3 py-2.5 rounded-lg bg-zinc-800 border border-zinc-700 text-zinc-200 text-sm focus:outline-none focus:border-indigo-500 transition-colors"
            placeholder="How others will see you"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="username" className="text-sm text-zinc-400">Username</label>
          <input
            id="username"
            type="text"
            value={username}
            onChange={e => setUsername(e.target.value)}
            required
            className="px-3 py-2.5 rounded-lg bg-zinc-800 border border-zinc-700 text-zinc-200 text-sm focus:outline-none focus:border-indigo-500 transition-colors"
            placeholder="your-username"
          />
          <p className="text-xs text-zinc-600">Lowercase letters, numbers, hyphens, underscores. Min 3 characters.</p>
        </div>

        {error && (
          <p className="text-sm text-rose-400">{error}</p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2.5 rounded-lg bg-indigo-500 text-white font-semibold text-sm hover:bg-indigo-400 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {saving ? 'Saving...' : 'Continue'}
        </button>
      </form>
    </div>
  );
}
