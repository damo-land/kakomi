import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { registerPush } from './push';
import { useAuth } from '@/contexts/AuthContext';

/**
 * Native shell bootstrap. No-ops on web (everything is guarded by isNativePlatform),
 * so it's safe to mount unconditionally and test in a browser.
 *
 * Responsibilities:
 *  - Status bar text follows the system appearance (Style.Default), matching
 *    the paper background, which follows prefers-color-scheme.
 *  - Hide the splash once React has mounted.
 *  - Catch OAuth deep links (land.damo.kakomi://callback?code=...) and route them
 *    to the in-app /callback handler, which exchanges the code for a session.
 *    (Wiring the Supabase redirect to this scheme happens in Phase 4 — native auth.)
 *  - Catch Universal Links (https://kakomi.club/play/...) and route the path into
 *    the SPA router, so a shared invite link opens straight to the game.
 *  - Android hardware back: steps back through web history, or exits the app
 *    at the first entry.
 *
 * Arrival and back links: a Universal Link navigates with `replace`, so on a
 * cold start the deep-linked screen is the first entry and `canGoBack()`
 * (src/lib/navHistory.ts) is false; BackLink then lands on its fallback. A push
 * tap pushes on top of the launch screen, so back returns there.
 */
export function useNativeShell() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const userId = user?.id ?? null;

  // Push needs a session: register on launch when signed in, and again when
  // someone signs in later in the session (registerPush skips repeats).
  useEffect(() => {
    if (!Capacitor.isNativePlatform() || !userId) return;
    registerPush((path) => navigate(path)).catch(() => {});
  }, [userId, navigate]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    // Default = dark text in light mode, light text in dark mode (iOS 13+).
    // Style.Dark (light text) was invisible on the light paper background.
    StatusBar.setStyle({ style: Style.Default }).catch(() => {});
    SplashScreen.hide().catch(() => {});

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

    // Android only (iOS never fires it): system back walks web history, and
    // leaves the app when there is nothing behind the current entry.
    const backSub = App.addListener('backButton', ({ canGoBack }) =>
      canGoBack ? window.history.back() : App.exitApp(),
    );

    // Cold start: a link that launched the app from a killed state is delivered
    // via getLaunchUrl, not the listener (which mounts after the event fires).
    App.getLaunchUrl()
      .then((res) => {
        if (res?.url) handleUrl(res.url);
      })
      .catch(() => {});

    return () => {
      sub.then((s) => s.remove()).catch(() => {});
      backSub.then((s) => s.remove()).catch(() => {});
    };
  }, [navigate]);
}
