import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { registerPush } from './push';

/**
 * Origin used for user-shareable links (e.g. game invites). Inside the native
 * shell `window.location.origin` is `capacitor://localhost`, which resolves
 * nowhere outside the app — so links must point at the production web origin.
 * Universal Links (iOS) then re-open the app from this URL when it's installed.
 */
const PUBLIC_WEB_ORIGIN = 'https://kakomi.club';

export const shareOrigin = () =>
  Capacitor.isNativePlatform() ? PUBLIC_WEB_ORIGIN : window.location.origin;

/**
 * Native shell bootstrap. No-ops on web (everything is guarded by isNativePlatform),
 * so it's safe to mount unconditionally and test in a browser.
 *
 * Responsibilities:
 *  - Dark status bar (the app is a dark theme → light status-bar content).
 *  - Hide the splash once React has mounted.
 *  - Catch OAuth deep links (land.damo.kakomi://callback?code=...) and route them
 *    to the in-app /callback handler, which exchanges the code for a session.
 *    (Wiring the Supabase redirect to this scheme happens in Phase 4 — native auth.)
 *  - Catch Universal Links (https://kakomi.club/play/...) and route the path into
 *    the SPA router, so a shared invite link opens straight to the game.
 */
export function useNativeShell() {
  const navigate = useNavigate();

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
    SplashScreen.hide().catch(() => {});
    registerPush((path) => navigate(path)).catch(() => {});

    const handleUrl = (url: string) => {
      try {
        const parsed = new URL(url);
        const hasCode = parsed.searchParams.get('code') || parsed.hash.includes('access_token');
        if (parsed.pathname.includes('callback') || hasCode) {
          // Close the system browser opened for OAuth, then hand off to /callback.
          Browser.close().catch(() => {});
          navigate(`/callback${parsed.search}${parsed.hash}`, { replace: true });
          return;
        }
        // Universal Link into the web origin (e.g. an invite: /play/join/CODE).
        if (parsed.hostname.endsWith('kakomi.club')) {
          navigate(`${parsed.pathname}${parsed.search}`, { replace: true });
        }
      } catch {
        // Ignore malformed deep links
      }
    };

    const sub = App.addListener('appUrlOpen', ({ url }) => handleUrl(url));

    // Cold start: a link that launched the app from a killed state is delivered
    // via getLaunchUrl, not the listener (which mounts after the event fires).
    App.getLaunchUrl()
      .then((res) => {
        if (res?.url) handleUrl(res.url);
      })
      .catch(() => {});

    return () => {
      sub.then((s) => s.remove()).catch(() => {});
    };
  }, [navigate]);
}
