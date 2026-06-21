import { defineRouting } from 'next-intl/routing';

/**
 * Single source of truth for locales + routing strategy.
 *
 * - `en` is the default and stays UNPREFIXED (`localePrefix: 'as-needed'`),
 *   so existing English URLs (`/play`, `/leaderboard`, …) are unchanged.
 * - `pl`, `ja`, `ko` are served under `/pl`, `/ja`, `/ko`.
 * - `localeDetection: true` enables Accept-Language negotiation in the proxy;
 *   the `NEXT_LOCALE` cookie takes precedence on return visits. No visible
 *   switcher is rendered — the locale is a side effect of detection.
 */
export const routing = defineRouting({
  locales: ['en', 'pl', 'ja', 'ko'],
  defaultLocale: 'en',
  localePrefix: 'as-needed',
  localeDetection: true,
});

export type Locale = (typeof routing.locales)[number];
