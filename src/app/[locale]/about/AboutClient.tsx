'use client';

import { NavShell } from '@/components/NavShell';
import { ScreenHead } from '@/components/brand/ScreenHead';
import { TextLink } from '@/components/brand/TextLink';

const KOFI_URL = 'https://ko-fi.com/kakomi_wall_go';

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

export function AboutClient() {
  return (
    <NavShell>
      <div className="flex items-start justify-center py-12 px-6">
        <div className="max-w-xl w-full flex flex-col gap-8">

          <ScreenHead eyebrow="About">Built for the love of it</ScreenHead>

          <div className="flex flex-col gap-3 -mt-2">
            <p className="type-body text-ink">
              Kakomi is a free place to play wall go online, the territory game from{' '}
              <ExternalTextLink href={DEVILS_PLAN_URL}>The Devil&apos;s Plan</ExternalTextLink>.
            </p>
            <TextLink href="/rules" arrow="forward">how wall go works</TextLink>
          </div>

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

        </div>
      </div>
    </NavShell>
  );
}
