// Shim for `@/i18n/navigation` (the next-intl locale-aware navigation APIs).
//
// The real module calls `createNavigation(routing)` from `next-intl/navigation`,
// which imports `redirect`/`permanentRedirect` from `next/navigation` — symbols
// the SPA's next-navigation shim doesn't provide. More importantly, the SPA is
// English-only for v1 (no locale prefixes), so locale-aware routing is a no-op.
//
// We therefore re-export plain react-router equivalents: `Link` from the
// next/link shim, `useRouter`/`usePathname` from the next-navigation shim, and
// unprefixed `redirect`/`getPathname` helpers. This removes `next-intl/navigation`
// from the SPA bundle entirely.
import NextLink from './next-link';

export const Link = NextLink;

export { useRouter, usePathname } from './next-navigation';

// English-only: hrefs carry no locale prefix, so pass them through unchanged.
export function getPathname({ href }: { href: string; locale?: string }): string {
  return href;
}

// Locale-aware redirect → plain location change (SPA has no SSR redirect).
export function redirect(href: string): never {
  window.location.assign(href);
  throw new Error(`redirect(${href})`);
}
