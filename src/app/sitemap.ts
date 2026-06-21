import type { MetadataRoute } from 'next';
import { routing } from '@/i18n/routing';
import { SITE_URL, localePath } from '@/lib/seo';

/**
 * Indexable public routes only — game sessions, profiles, join, and auth pages
 * are deliberately excluded (noindex / private). Each route is emitted once for
 * the default locale with per-locale `alternates.languages` (hreflang) so GSC
 * sees the full cluster. `localePrefix: 'as-needed'` keeps `en` unprefixed.
 */
const ROUTES: { path: string; priority: number }[] = [
  { path: '', priority: 1 },
  { path: '/rules', priority: 0.8 },
  { path: '/about', priority: 0.6 },
  { path: '/leaderboard', priority: 0.5 },
  { path: '/privacy', priority: 0.2 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  return ROUTES.map(({ path, priority }) => {
    const languages: Record<string, string> = {};
    for (const locale of routing.locales) {
      languages[locale] = `${SITE_URL}${localePath(locale, path)}`;
    }
    languages['x-default'] = `${SITE_URL}${localePath(routing.defaultLocale, path)}`;
    return {
      url: `${SITE_URL}${localePath(routing.defaultLocale, path)}`,
      changeFrequency: 'weekly',
      priority,
      alternates: { languages },
    };
  });
}
