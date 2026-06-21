import type { Metadata } from 'next';
import { Suspense } from 'react';
import { hasLocale } from 'next-intl';
import { GameStoreProvider } from '@/store/GameStoreProvider';
import { Game } from '@/components/Game';
import { JsonLd } from '@/components/JsonLd';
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
  return { alternates: alternatesFor(safe, '') };
}

export default async function Home({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safe = hasLocale(routing.locales, locale)
    ? (locale as Locale)
    : routing.defaultLocale;
  const homeUrl = `${SITE_URL}${localePath(safe, '')}`;

  // Entity triad bound here: Kakomi (the site) ↔ Wall Go / 벽바둑 (the game) ↔
  // The Devil's Plan (the source show). VideoGame folds in SoftwareApplication
  // fields (free, browser) for "free / no install" eligibility.
  const videoGameLd = {
    '@context': 'https://schema.org',
    '@type': 'VideoGame',
    name: 'Kakomi — Wall Go online',
    alternateName: ['Wall Go', '벽바둑'],
    url: homeUrl,
    description:
      'Play Wall Go online — move stones, build walls, and claim territory. The board game from The Devil’s Plan.',
    applicationCategory: 'GameApplication',
    operatingSystem: 'Web Browser',
    genre: 'Abstract strategy board game',
    gamePlatform: 'Web browser',
    playMode: ['SinglePlayer', 'MultiPlayer'],
    numberOfPlayers: {
      '@type': 'QuantitativeValue',
      minValue: 2,
      maxValue: 4,
    },
    about: 'Wall Go, the territory game from The Devil’s Plan',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  };

  return (
    <>
      {/* Outside Suspense so the structured data lands in the initial static
          HTML rather than React's streamed payload — crawlers read it directly. */}
      <JsonLd data={videoGameLd} />
      <Suspense>
        <GameStoreProvider>
          <Game />
        </GameStoreProvider>
      </Suspense>
    </>
  );
}
