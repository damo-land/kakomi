import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { JsonLd } from '@/components/JsonLd';
import { RulesClient, RULES_FAQ } from '@/components/RulesClient';
import { routing } from '@/i18n/routing';
import type { Locale } from '@/i18n/routing';
import { SITE_URL, alternatesFor, localePath } from '@/lib/seo';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const safe = hasLocale(routing.locales, locale)
    ? (locale as Locale)
    : routing.defaultLocale;
  const t = await getTranslations({ locale: safe, namespace: 'seo.rules' });
  return {
    title: t('title'),
    description: t('description'),
    alternates: alternatesFor(safe, '/rules'),
  };
}

export default async function RulesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safe = hasLocale(routing.locales, locale)
    ? (locale as Locale)
    : routing.defaultLocale;
  const homeUrl = `${SITE_URL}${localePath(safe, '')}`;
  const rulesUrl = `${SITE_URL}${localePath(safe, '/rules')}`;

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Kakomi', item: homeUrl },
      { '@type': 'ListItem', position: 2, name: 'Wall Go rules', item: rulesUrl },
    ],
  };

  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: RULES_FAQ.map(({ q, a }) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
  };

  return (
    <>
      <JsonLd data={[breadcrumbLd, faqLd]} />
      <RulesClient />
    </>
  );
}
