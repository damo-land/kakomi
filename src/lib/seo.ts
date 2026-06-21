import { routing } from '@/i18n/routing';
import type { Locale } from '@/i18n/routing';

/**
 * Production origin for absolute URLs (canonical, hreflang, sitemap, OG).
 * Overridable per-environment via NEXT_PUBLIC_SITE_URL (Vercel preview/prod),
 * falling back to the production domain.
 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? 'https://kakomi.club'
).replace(/\/$/, '');

/**
 * Build the locale-prefixed path for a route under `localePrefix: 'as-needed'`:
 * the default locale (en) is unprefixed; pl/ja/ko are served under `/<locale>`.
 * `path` is the locale-agnostic route (e.g. '' for home, '/rules').
 */
export function localePath(locale: Locale, path: string): string {
  const prefix = locale === routing.defaultLocale ? '' : `/${locale}`;
  return `${prefix}${path}` || '/';
}

/**
 * Per-page canonical + hreflang alternates for `metadata.alternates`.
 * Canonical points at the current locale's URL; `languages` maps every locale
 * plus `x-default` (→ the unprefixed default-locale URL). All absolute so the
 * tags are unambiguous regardless of `metadataBase` quirks.
 */
export function alternatesFor(
  locale: Locale,
  path: string,
): { canonical: string; languages: Record<string, string> } {
  const languages: Record<string, string> = {};
  for (const l of routing.locales) {
    languages[l] = `${SITE_URL}${localePath(l, path)}`;
  }
  languages['x-default'] = `${SITE_URL}${localePath(routing.defaultLocale, path)}`;
  return {
    canonical: `${SITE_URL}${localePath(locale, path)}`,
    languages,
  };
}
