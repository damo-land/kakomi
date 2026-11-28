import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { NavShell } from '@/components/NavShell';
import { PrivacyPolicy } from '@/components/PrivacyPolicy';
import { routing } from '@/i18n/routing';
import type { Locale } from '@/i18n/routing';
import { alternatesFor } from '@/lib/seo';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const safe = hasLocale(routing.locales, locale)
    ? (locale as Locale)
    : routing.defaultLocale;
  return {
    title: 'Privacy policy',
    description: 'How Kakomi handles your data.',
    alternates: alternatesFor(safe, '/privacy'),
  };
}

export default function PrivacyPage() {
  return (
    <NavShell back="/">
      <PrivacyPolicy />
    </NavShell>
  );
}
