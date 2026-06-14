import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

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

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const origin = request.headers.get('origin');
  const isApi = pathname.startsWith('/api/');

  // CORS preflight — answer immediately, no session work needed.
  if (isApi && request.method === 'OPTIONS') {
    return new NextResponse(null, { status: 204, headers: corsHeaders(origin) });
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://localhost:54321',
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'dummy-key-for-build',
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Refresh the auth session on every request so tokens don't expire mid-session
  await supabase.auth.getUser();

  // Attach CORS headers to API responses (cross-origin SPA / app callers).
  if (isApi) {
    for (const [key, value] of Object.entries(corsHeaders(origin))) {
      supabaseResponse.headers.set(key, value);
    }
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|onnx)$).*)',
  ],
};
