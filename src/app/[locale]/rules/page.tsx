import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { NavShell } from '@/components/NavShell';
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
  const t = await getTranslations({ locale: safe, namespace: 'seo.rules' });
  return {
    title: t('title'),
    description: t('description'),
    alternates: alternatesFor(safe, '/rules'),
  };
}

// Frequently-asked questions surfaced both as real HTML and as FAQPage JSON-LD.
const FAQ: { q: string; a: string }[] = [
  {
    q: 'What is Wall Go?',
    a: 'Wall Go (Korean: 벽바둑) is an abstract strategy board game for 2 to 4 players, played on a 7×7 grid. Each turn you move one of your stones up to two steps and build a wall, racing to enclose the most territory.',
  },
  {
    q: 'Is Wall Go from The Devil’s Plan?',
    a: 'Yes. Wall Go featured as one of the games in The Devil’s Plan, the Netflix strategy competition show. Kakomi is a free online version of that game.',
  },
  {
    q: 'How many players can play Wall Go?',
    a: 'Wall Go supports 2 to 4 players. You can play locally on one device, online against other people, or against the AI bot.',
  },
  {
    q: 'How do you win at Wall Go?',
    a: 'You win by claiming the most territory — enclosed areas of the board containing only your own stones. Each territory cell is worth one point, and the highest total score wins.',
  },
  {
    q: 'Is Kakomi free to play?',
    a: 'Yes. Kakomi is free to play in any web browser, with no ads and no paywalls.',
  },
  {
    q: 'How is Wall Go different from Go?',
    a: 'Both are territory games, but in Wall Go you move stones around the board and build permanent walls between cells, rather than placing fixed stones to surround empty points as in Go.',
  },
];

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
    mainEntity: FAQ.map(({ q, a }) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
  };

  return (
    <NavShell>
      <JsonLd data={[breadcrumbLd, faqLd]} />
      <div className="flex items-start justify-center py-16 px-6">
        <div className="max-w-xl w-full flex flex-col gap-8">

          {/* Header */}
          <div>
            <div className="flex items-center gap-3 mb-4">
              <span className="font-serif text-accent text-[56px] leading-none">囲</span>
              <h1 className="font-serif text-ink-1 text-[40px] leading-[52px] font-medium tracking-tight">Wall Go rules</h1>
            </div>
            <p className="text-ink-1 text-[15px] leading-[23px]">
              Wall Go (벽바둑) is a 2–4 player territory game played on a 7×7 board — the game from <a href="https://www.netflix.com/title/81653386?utm_source=kakomi&utm_medium=web&utm_campaign=rules" target="_blank" rel="noopener noreferrer" className="text-accent hover:text-accent-dim transition-colors">The Devil&apos;s Plan</a>. Here is the full ruleset.
            </p>
          </div>

          <div className="flex flex-col gap-6 text-[15px] leading-[23px] text-ink-1">
            <section>
              <h2 className="font-semibold text-[20px] leading-[26px] text-ink-1 mb-2">Objective</h2>
              <p>Move your stones and build walls to carve out <strong>territory</strong> — enclosed areas containing only your stones. The player with the most territory wins.</p>
            </section>

            <section>
              <h2 className="font-semibold text-[20px] leading-[26px] text-ink-1 mb-2">Setup</h2>
              <ul className="list-disc ml-5 space-y-1.5">
                <li>The board is 7x7 with 2 to 4 players</li>
                <li>Each player starts with stones in fixed corner positions</li>
                <li>Additional stones are placed in a <strong>snake draft</strong> (1-2-2-1) to balance the advantage of placing first</li>
                <li>After placement, the player who <strong>did not place last</strong> moves first</li>
              </ul>
            </section>

            <section>
              <h2 className="font-semibold text-[20px] leading-[26px] text-ink-1 mb-2">Each turn</h2>
              <ol className="list-decimal ml-5 space-y-2">
                <li>
                  <strong>Select</strong> one of your stones
                </li>
                <li>
                  <strong>Move</strong> 0, 1, or 2 steps
                  <ul className="list-disc ml-5 mt-1 space-y-0.5 text-ink-2">
                    <li>Each step: up, down, left, or right</li>
                    <li>Cannot cross walls or pass through other stones</li>
                  </ul>
                </li>
                <li>
                  <strong>Build a wall</strong> on any open side of your stone&apos;s current cell
                </li>
              </ol>
            </section>

            <section>
              <h2 className="font-semibold text-[20px] leading-[26px] text-ink-1 mb-2">Walls</h2>
              <ul className="list-disc ml-5 space-y-1.5">
                <li>Walls are <strong>permanent</strong> once placed</li>
                <li>Walls cannot be placed on the board&apos;s outer edge — the edge already acts as a natural wall</li>
                <li>You may wall in an opponent&apos;s stone — trapping is legal</li>
                <li>Walls appear as coloured borders matching the player who placed them</li>
              </ul>
            </section>

            <section>
              <h2 className="font-semibold text-[20px] leading-[26px] text-ink-1 mb-2">Match end</h2>
              <p>The match ends when every empty cell on the board belongs to a player&apos;s territory — all space is claimed.</p>
            </section>

            <section>
              <h2 className="font-semibold text-[20px] leading-[26px] text-ink-1 mb-2">Scoring</h2>
              <ul className="list-disc ml-5 space-y-1.5">
                <li>Each territory cell = <strong>1 point</strong></li>
                <li>Highest total score wins</li>
                <li>If tied: player with the <strong>largest single territory</strong> wins</li>
                <li>If still tied: draw</li>
              </ul>
            </section>

            <section>
              <h2 className="font-semibold text-[20px] leading-[26px] text-ink-1 mb-2">Handicap</h2>
              <ul className="list-disc ml-5 space-y-1.5">
                <li>A <strong>territory bonus</strong> can be given to any player to balance skill differences</li>
                <li>The bonus points are added to that player&apos;s final score</li>
                <li>All players still have the same stones, moves, and walls</li>
              </ul>
            </section>

            <section>
              <h2 className="font-semibold text-[20px] leading-[26px] text-ink-1 mb-2">Time limit</h2>
              <p>Configurable per match. If time runs out, a random move and wall placement are made automatically.</p>
            </section>

            <section>
              <h2 className="font-semibold text-[20px] leading-[26px] text-ink-1 mb-2">Bot opponent</h2>
              <p>Any player can be set to a bot in the new match dialog. The bot evaluates moves based on territory control, stone mobility, and board influence. The timer is paused during bot turns.</p>
            </section>
          </div>

          {/* FAQ — also emitted as FAQPage JSON-LD above */}
          <section className="flex flex-col gap-4">
            <h2 className="font-serif text-ink-1 text-[28px] leading-[36px] font-medium tracking-tight">Frequently asked questions</h2>
            <div className="flex flex-col gap-5 text-[15px] leading-[23px] text-ink-1">
              {FAQ.map(({ q, a }) => (
                <div key={q} className="flex flex-col gap-1">
                  <h3 className="font-semibold text-ink-1">{q}</h3>
                  <p className="text-ink-2">{a}</p>
                </div>
              ))}
            </div>
          </section>

        </div>
      </div>
    </NavShell>
  );
}
