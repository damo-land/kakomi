/**
 * Origin used for user-shareable links (e.g. game invites). Inside the native
 * shell `window.location.origin` is `capacitor://localhost`, which resolves
 * nowhere outside the app, so links point at the production web origin.
 * Universal Links (iOS) then re-open the app from this URL when installed.
 *
 * Shared code can't import `@capacitor/core` (the Next app doesn't install
 * it), so native is detected through the global the Capacitor bridge sets.
 */
const PUBLIC_WEB_ORIGIN = 'https://kakomi.club';

type CapacitorGlobal = { isNativePlatform?: () => boolean };

function isNativeShell(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.location.protocol === 'capacitor:') return true;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  return !!cap?.isNativePlatform?.();
}

export const shareOrigin = (): string =>
  isNativeShell() ? PUBLIC_WEB_ORIGIN : window.location.origin;
