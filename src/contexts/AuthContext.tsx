'use client';

import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type { User } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import type { Profile } from '@/lib/supabase/types';

interface AuthState {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  needsOnboarding: boolean;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthState>({
  user: null,
  profile: null,
  loading: true,
  needsOnboarding: false,
  signOut: async () => {},
  refreshProfile: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  const supabase = createClient();

  const fetchProfile = useCallback(async (u: User) => {
    console.log('[Auth] fetchProfile called for:', u.id.slice(0, 8));
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', u.id)
      .single();

    console.log('[Auth] fetchProfile result:', { data: !!data, error: error?.code, errorMsg: error?.message });

    if (data) {
      setProfile(data);
      setNeedsOnboarding(false);
    } else if (error && error.code === 'PGRST116') {
      // No rows found — user needs onboarding
      setProfile(null);
      setNeedsOnboarding(true);
    } else if (error) {
      // Network/other error — keep existing profile state if we have one
      console.error('Failed to fetch profile:', error);
      // Don't clear profile on transient errors
    } else {
      setProfile(null);
      setNeedsOnboarding(true);
    }
  }, [supabase]);

  const refreshProfile = useCallback(async () => {
    if (user) await fetchProfile(user);
  }, [user, fetchProfile]);

  useEffect(() => {
    let aborted = false;

    supabase.auth.getUser().then(({ data: { user: u } }: { data: { user: User | null } }) => {
      console.log('[Auth] getUser resolved, aborted:', aborted, 'user:', u?.id?.slice(0, 8));
      if (aborted) return;
      setUser(u);
      if (u) {
        fetchProfile(u).catch((e) => { console.error('[Auth] fetchProfile error:', e); }).finally(() => { if (!aborted) setLoading(false); });
      } else {
        setLoading(false);
      }
    }).catch((e: unknown) => {
      console.error('[Auth] getUser error:', e);
      if (!aborted) setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event: string, session: { user: User | null } | null) => {
        if (aborted) return;
        const newUser = session?.user ?? null;
        setUser(newUser);
        if (newUser) {
          await fetchProfile(newUser);
        } else {
          setProfile(null);
          setNeedsOnboarding(false);
        }
        if (!aborted) setLoading(false);
      },
    );

    return () => {
      aborted = true;
      subscription.unsubscribe();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
    setNeedsOnboarding(false);
  }, [supabase]);

  return (
    <AuthContext.Provider value={{ user, profile, loading, needsOnboarding, signOut, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
