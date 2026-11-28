import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import createIntlMiddleware from 'next-intl/middleware';
import { routing } from '@/i18n/routing';

// Origins allowed to call the API cross-origin (the SPA / Capacitor app).
// The Next.js web app is same-origin and doesn't need CORS.
const ALLOWED_ORIGINS = new Set(
  [
    'http://localhost:5173', // Vite dev
    'http://localhost:4173', // Vite preview
    'capacitor://localhost', // Capacitor iOS
    'https://localhost', // Capacitor iOS (alt)
    'http://localhost', // Capacitor Android
    'https://kakomi.club', // production web
    'https://www.kakomi.club',
    process.env.NEXT_PUBLIC_WEB_ORIGIN, // extra/override production origin
  ].filter(Boolean) as string[],
);

function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

// next-intl locale middleware (Accept-Language detection, NEXT_LOCALE cookie,
// redirect-to-prefix). Configured from the single routing source of truth.
const intlMiddleware = createIntlMiddleware(routing);

/**
 * Refresh the Supabase auth session, writing any rotated auth cookies onto the
 * provided `response`. We pass in the response that next-intl already produced
 * (for page routes) so the locale rewrite/cookie AND the auth cookies live on a
 * single response — letting Supabase create its own `NextResponse.next()` here
 * would discard next-intl's work and cause intermittent logouts / lost locale.
 */
async function refreshSession(
  request: NextRequest,
  response: NextResponse,
): Promise<NextResponse> {
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://localhost:54321',
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'dummy-key-for-build',
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  await supabase.auth.getUser();
  return response;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // API routes and the OAuth callback have no locale — skip intl entirely.
  const isApi = pathname.startsWith('/api/');
  const isCallback = pathname === '/callback' || pathname.startsWith('/callback/');

  if (isApi) {
    const origin = request.headers.get('origin');

    // CORS preflight — answer immediately, no session work needed.
    if (request.method === 'OPTIONS') {
      return new NextResponse(null, { status: 204, headers: corsHeaders(origin) });
    }

    const response = await refreshSession(request, NextResponse.next({ request }));
    for (const [key, value] of Object.entries(corsHeaders(origin))) {
      response.headers.set(key, value);
    }
    return response;
  }

  if (isCallback) {
    // Auth refresh only; no locale, no CORS (same-origin redirect target).
    return refreshSession(request, NextResponse.next({ request }));
  }

  // Page routes: resolve locale first. The intl middleware may issue a 307
  // redirect (to a locale prefix) or set the NEXT_LOCALE cookie on a rewrite.
  const intlResponse = intlMiddleware(request);

  // On a redirect, skip session refresh — the follow-up request will refresh.
  if (intlResponse.headers.has('location')) {
    return intlResponse;
  }

  // Otherwise thread auth-refresh cookies onto next-intl's response so both the
  // locale cookie and rotated auth cookies survive on one response.
  return refreshSession(request, intlResponse);
}

export const config = {
  matcher: [
    // Exclude framework internals, static assets, the SEO metadata routes
    // (sitemap/robots/llms.txt/opengraph-image) and .well-known (the AASA file
    // for iOS Universal Links) so next-intl doesn't rewrite them to a locale
    // prefix and 404 them.
    '/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|llms.txt|opengraph-image|\\.well-known|.*\\.(?:svg|png|jpg|jpeg|gif|webp|onnx|woff2?|ttf|otf)$).*)',
  ],
};
