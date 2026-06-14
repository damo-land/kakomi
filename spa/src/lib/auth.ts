import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { createClient } from '@/lib/supabase/client';

export type OAuthProvider = 'google' | 'apple';

// Flip to true once the Apple provider is enabled in Supabase (needs a paid Apple
// Developer account). Required for App Store submission (Guideline 4.8).
export const APPLE_SIGNIN_ENABLED = false;

// Custom URL scheme registered natively (see spa/NATIVE_SETUP.md). On device the
// OAuth provider redirects here; the App appUrlOpen listener (native.ts) routes it
// to the in-app /callback, which exchanges the code for a session (PKCE).
const NATIVE_SCHEME = 'land.damo.kakomi';

/**
 * Provider sign-in that works on both web and native:
 *  - Web: Supabase performs a full-page redirect to the provider, back to /callback.
 *  - Native: we open the provider URL in the SYSTEM browser (ASWebAuthenticationSession /
 *    Custom Tab). Google blocks OAuth inside embedded webviews, so an in-app webview
 *    redirect is not an option. The provider returns to the custom URL scheme.
 */
export async function signInWithProvider(provider: OAuthProvider, redirect = '/'): Promise<void> {
  const supabase = createClient();
  const native = Capacitor.isNativePlatform();

  const redirectTo = native
    ? `${NATIVE_SCHEME}://callback?redirect=${encodeURIComponent(redirect)}`
    : `${window.location.origin}/callback?redirect=${encodeURIComponent(redirect)}`;

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo, skipBrowserRedirect: native },
  });
  if (error) throw error;

  if (native && data?.url) {
    await Browser.open({ url: data.url });
  }
}
