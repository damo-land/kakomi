import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { registerPush } from './push';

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
 */
export function useNativeShell() {
  const navigate = useNavigate();

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
    SplashScreen.hide().catch(() => {});
    registerPush((path) => navigate(path)).catch(() => {});

    const sub = App.addListener('appUrlOpen', ({ url }) => {
      try {
        const parsed = new URL(url);
        const hasCode = parsed.searchParams.get('code') || parsed.hash.includes('access_token');
        if (parsed.pathname.includes('callback') || hasCode) {
          // Close the system browser opened for OAuth, then hand off to /callback.
          Browser.close().catch(() => {});
          navigate(`/callback${parsed.search}${parsed.hash}`, { replace: true });
        }
      } catch {
        // Ignore malformed deep links
      }
    });

    return () => {
      sub.then((s) => s.remove()).catch(() => {});
    };
  }, [navigate]);
}
