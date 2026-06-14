import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js';

// SPA / Capacitor Supabase client. Unlike the Next web app (which uses the cookie-based
// @supabase/ssr client for SSR), the native app MUST store auth in localStorage:
// during OAuth the WKWebView backgrounds while SFSafariViewController is open, and iOS
// can clear cookies from a backgrounded WKWebView — which would drop the PKCE code
// verifier and break exchangeCodeForSession. localStorage survives backgrounding.
//
// Aliased in for '@/lib/supabase/client' via vite.config.ts, so all shared code uses this.
let client: SupabaseClient | null = null;

export function createClient(): SupabaseClient {
  if (client) return client;

  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

  client = createSupabaseClient(url, key, {
    auth: {
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      // We exchange the code manually in the /callback route after the deep link,
      // so don't auto-parse the URL on load.
      detectSessionInUrl: false,
      storage: window.localStorage,
      storageKey: 'kakomi-auth',
    },
  });
  return client;
}
