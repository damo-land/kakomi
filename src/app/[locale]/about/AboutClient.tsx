'use client';

import { useState } from 'react';
import { NavShell } from '@/components/NavShell';
import { ScreenHead } from '@/components/brand/ScreenHead';
import { TextLink } from '@/components/brand/TextLink';

const KOFI_URL = 'https://ko-fi.com/kakomi_wall_go';

type Tab = 'story' | 'rules';

const DEVILS_PLAN_URL =
  'https://www.netflix.com/title/81653386?utm_source=kakomi&utm_medium=web&utm_campaign=about';

function ExternalTextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="group text-link text-ink"
    >
      {children}
      <span aria-hidden className="inline-block text-prime transition-transform duration-[250ms] group-hover:translate-x-[5px]"> →</span>
    </a>
  );
}

function RuleSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-hair pt-5">
      <h3 className="type-title text-ink mb-2">{title}</h3>
      <div className="type-body text-faded space-y-2">{children}</div>
    </section>
  );
}

export function AboutClient() {
  const [tab, setTab] = useState<Tab>('story');

  return (
    <NavShell>
      <div className="flex items-start justify-center py-12 px-6">
        <div className="max-w-xl w-full flex flex-col gap-8">

          <ScreenHead eyebrow="About">Built for the love of it</ScreenHead>

          <p className="type-body text-ink -mt-2">
            Kakomi is a free place to play wall go online, the territory game from{' '}
            <ExternalTextLink href={DEVILS_PLAN_URL}>The Devil&apos;s Plan</ExternalTextLink>.
          </p>

          {/* Tabs: lowercase words, the travelling dot */}
          <div className="flex gap-6 -mt-2">
            {(['story', 'rules'] as const).map(t => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`relative pb-2 text-[15px] font-medium transition-colors cursor-pointer ${
                  tab === t ? 'text-ink' : 'text-faded hover:text-ink'
                }`}
              >
                {t}
                {tab === t && (
                  <span aria-hidden className="absolute left-1/2 -translate-x-1/2 bottom-0 w-1.5 h-1.5 rounded-full bg-prime" />
                )}
              </button>
            ))}
          </div>

          {tab === 'story' ? (
            <div className="flex flex-col gap-10">
              {/* Origin story */}
              <div className="flex flex-col gap-3">
                <h2 className="type-micro text-faded">How it started</h2>
                <div className="type-body text-ink flex flex-col gap-3">
                  <p>
                    I&apos;m Damo. I play Go and have followed Lee Sedol&apos;s career for years. When he
                    appeared on The Devil&apos;s Plan, I watched the show. He left early, but I stayed,
                    and the wall go game caught my attention. I&apos;d never seen it before.
                  </p>
                  <p>
                    I looked for somewhere to play it online. A few places existed, but none had a
                    strong AI opponent or enough players for a real match. So I built my own.
                  </p>
                </div>
              </div>

              {/* AI */}
              <div className="flex flex-col gap-3">
                <h2 className="type-micro text-faded">The AI</h2>
                <div className="type-body text-ink flex flex-col gap-3">
                  <p>
                    I wanted to see if the approach behind AlphaGo Zero, self-play and neural
                    networks, could produce a strong wall go player. The AI trains against itself
                    and improves over time.
                  </p>
                  <p>
                    The model is still training. The expert difficulty you can play today is an
                    early checkpoint: a test of the approach, not the finished product. Training
                    takes compute I don&apos;t have much of, so progress is slow. But it plays a real
                    game already, and it will keep getting stronger.
                  </p>
                </div>
              </div>

              {/* Support */}
              <div className="flex flex-col gap-3 border-t border-hair pt-8">
                <h2 className="type-headline text-ink">
                  Keep kakomi running
                  <span aria-hidden className="inline-block bg-prime align-baseline" style={{ width: '0.14em', height: '0.14em', marginLeft: '0.09em' }} />
                </h2>
                <p className="type-body text-ink">
                  Kakomi is free, with no ads and no paywalls. Servers, the database and AI
                  training cost around $30 a month. If you enjoy playing, consider helping cover
                  that.
                </p>
                <div className="mt-1">
                  <ExternalTextLink href={KOFI_URL}>support kakomi on ko-fi</ExternalTextLink>
                </div>
                <p className="type-label text-faded">
                  One-time or monthly. Every contribution goes directly to hosting and compute.
                </p>
              </div>

              {/* Footer */}
              <p className="type-label text-faded">© vibed by Damo</p>
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              <RuleSection title="Objective">
                <p>Move your stones and build walls to enclose territory: areas that contain only your stones. The most territory wins.</p>
              </RuleSection>

              <RuleSection title="Setup">
                <p>The board is 7×7, for 2 to 4 players. Each player starts with stones in fixed corner positions; the rest are placed in a snake draft (1-2-2-1) to balance going first. After placement, the player who did not place last moves first.</p>
              </RuleSection>

              <RuleSection title="Each turn">
                <p>Select one of your stones, move it 0, 1 or 2 steps (up, down, left or right; never through walls or other stones), then build a wall on any open side of the cell you land on.</p>
              </RuleSection>

              <RuleSection title="Walls">
                <p>Walls are permanent. They cannot sit on the board&apos;s outer edge, which already acts as a wall. Walling in an opponent&apos;s stone is legal. Each wall shows its builder&apos;s colour.</p>
              </RuleSection>

              <RuleSection title="Match end">
                <p>The match ends when every empty cell belongs to someone&apos;s territory: all space is claimed.</p>
              </RuleSection>

              <RuleSection title="Scoring">
                <p>Each territory cell scores one point; the highest total wins. Ties go to the largest single territory, and if still level the match is a draw.</p>
              </RuleSection>

              <RuleSection title="Handicap">
                <p>A territory bonus can be given to any player to balance skill. The bonus is added to that player&apos;s final score; stones, moves and walls stay the same for everyone.</p>
              </RuleSection>

              <RuleSection title="Time limit">
                <p>Configurable per match. If time runs out, a random move and wall are played for you.</p>
              </RuleSection>

              <RuleSection title="The bot">
                <p>Any seat can be a bot, set up in the new match sheet. It judges moves on territory, mobility and influence. The clock pauses on bot turns.</p>
              </RuleSection>
            </div>
          )}

        </div>
      </div>
    </NavShell>
  );
}
