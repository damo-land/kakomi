import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { routing } from '@/i18n/routing';
import type { Locale } from '@/i18n/routing';
import { alternatesFor } from '@/lib/seo';
import { LeaderboardClient } from './LeaderboardClient';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const safe = hasLocale(routing.locales, locale)
    ? (locale as Locale)
    : routing.defaultLocale;
  const t = await getTranslations({ locale: safe, namespace: 'seo.leaderboard' });
  return {
    title: t('title'),
    description: t('description'),
    alternates: alternatesFor(safe, '/leaderboard'),
  };
}

export default function LeaderboardPage() {
  return <LeaderboardClient />;
}
