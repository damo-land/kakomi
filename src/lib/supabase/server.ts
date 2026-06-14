import { createServerClient } from '@supabase/ssr';
import { createClient as createJsClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://localhost:54321';
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'dummy-key-for-build';

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    SUPABASE_URL,
    SUPABASE_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing sessions.
          }
        },
      },
    },
  );
}

/**
 * Admin client using the secret key — bypasses RLS.
 * Use for privileged server-side operations like rating updates.
 */
export function createAdminClient() {
  return createJsClient(
    SUPABASE_URL,
    process.env.SUPABASE_SECRET_KEY || 'dummy-key-for-build',
  );
}

/**
 * Token-scoped client for cross-origin (SPA / Capacitor app) requests that send
 * `Authorization: Bearer <access_token>` instead of cookies. The JWT is forwarded
 * on every PostgREST request, so RLS applies exactly as it would for a cookie session.
 */
export function createClientWithToken(token: string) {
  return createJsClient(SUPABASE_URL, SUPABASE_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Returns an authenticated Supabase client for an API route, supporting both:
 *  - Bearer token  → SPA / Capacitor app (cross-origin, no cookies)
 *  - Cookie session → the Next.js web app (same-origin)
 * Use in place of createClient() in route handlers so both front-ends work.
 */
export async function getAuthedClient(request: Request) {
  const authHeader = request.headers.get('authorization');
  if (authHeader?.startsWith('Bearer ')) {
    return createClientWithToken(authHeader.slice(7));
  }
  return createClient();
}
