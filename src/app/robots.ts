import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/seo';

/**
 * Allow crawling of public content; disallow private/ephemeral routes (game
 * sessions, profiles, invites, auth, API). AI crawlers (GPTBot, ClaudeBot,
 * PerplexityBot, Google-Extended, …) are intentionally NOT blocked — being
 * cited by generative engines is a goal (GEO).
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/api/',
          '/play/',
          '/profile/',
          '/login',
          '/signup',
          '/onboarding',
          '/callback',
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
