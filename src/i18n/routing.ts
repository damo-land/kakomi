import { defineRouting } from 'next-intl/routing';

/**
 * Single source of truth for locales + routing strategy.
 *
 * English-only for now. pl/ja/ko are deferred until after the mobile release.
 * The next-intl plumbing stays in place, so languages can be re-added later by
 * restoring the locales array below + the message catalogs (see docs/I18N_PLAN.md).
 * Everything downstream (sitemap, hreflang, generateStaticParams, navigation)
 * keys off this array, so en-only here means no /pl /ja /ko routes are served.
 *
 * - `en` is the default and stays UNPREFIXED (`localePrefix: 'as-needed'`),
 *   so URLs (`/play`, `/leaderboard`, …) are unchanged.
 */
export const routing = defineRouting({
  locales: ['en'],
  defaultLocale: 'en',
  localePrefix: 'as-needed',
  localeDetection: true,
});

export type Locale = (typeof routing.locales)[number];
