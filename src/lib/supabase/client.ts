import { createBrowserClient } from '@supabase/ssr';

let client: ReturnType<typeof createBrowserClient> | null = null;

export function createClient() {
  if (client) return client;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    // Return a dummy client that no-ops during build/prerender
    return createBrowserClient(
      'http://localhost:54321',
      'dummy-key-for-build',
    );
  }

  client = createBrowserClient(url, key, {
    auth: {
      flowType: 'pkce',
      // Bypass Web Locks API to avoid deadlock in React Strict Mode
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      lock: (async (_name: string, _acquireTimeout: number, fn: () => any) => {
        return await fn();
      }) as any,
    },
  });
  return client;
}
