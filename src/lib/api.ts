import { createClient } from '@/lib/supabase/client';

// Shared API client for both front-ends:
//  - Next.js web app: API_BASE = '' (same-origin); Bearer also attached (harmless).
//  - Vite SPA / Capacitor app: API_BASE = the hosted Next host; Bearer is REQUIRED
//    because cross-origin requests don't send cookies. The API routes accept the
//    token via getAuthedClient() and validate it with supabase.auth.getUser().
//
// In the SPA build, Vite injects process.env.NEXT_PUBLIC_API_BASE_URL via `define`.
const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || '';

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const supabase = createClient();
  const { data: { session } } = await supabase.auth.getSession();

  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (session?.access_token) {
    headers.set('Authorization', `Bearer ${session.access_token}`);
  }

  return fetch(`${API_BASE}${path}`, { ...init, headers });
}
