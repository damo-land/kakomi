import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'path';

// Monorepo: this Vite SPA reuses the framework-agnostic code in ../src via the `@` alias.
// `next/link` and `next/navigation` are shimmed to react-router so shared components
// compile unedited. `process.env.NEXT_PUBLIC_*` is injected via `define` so the existing
// Supabase browser client (../src/lib/supabase/client.ts) works without modification.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, resolve(__dirname), '');
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      // Array form so the specific supabase override is matched before the general '@'.
      alias: [
        { find: 'next/link', replacement: resolve(__dirname, 'src/shims/next-link.tsx') },
        { find: 'next/navigation', replacement: resolve(__dirname, 'src/shims/next-navigation.tsx') },
        // The SPA is English-only (no locale prefixes), so the next-intl locale-aware
        // navigation APIs are shimmed to plain react-router. This also keeps
        // `next-intl/navigation` (which imports unsupported `redirect`/`permanentRedirect`
        // from `next/navigation`) out of the bundle. Matched before the general '@'.
        { find: '@/i18n/navigation', replacement: resolve(__dirname, 'src/shims/i18n-navigation.tsx') },
        // Native app uses a localStorage-backed client (not the cookie ssr client) so the
        // PKCE code verifier survives the OAuth browser round-trip.
        { find: '@/lib/supabase/client', replacement: resolve(__dirname, 'src/lib/supabase-client.ts') },
        { find: '@', replacement: resolve(__dirname, '../src') },
      ],
    },
    define: {
      'process.env.NEXT_PUBLIC_SUPABASE_URL': JSON.stringify(env.VITE_SUPABASE_URL),
      'process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(env.VITE_SUPABASE_PUBLISHABLE_KEY),
      'process.env.NEXT_PUBLIC_API_BASE_URL': JSON.stringify(env.VITE_API_BASE_URL || ''),
    },
    server: {
      // Allow importing files from the repo root (../src)
      fs: { allow: [resolve(__dirname, '..')] },
    },
  };
});
