'use client';

import { NavShell } from '@/components/NavShell';
import { ScreenHead } from '@/components/brand/ScreenHead';
import { ExternalLink, TextLink } from '@/components/brand/TextLink';
import { withStop } from '@/components/brand/Stop';

const KOFI_URL = 'https://ko-fi.com/kakomi_wall_go';

const DEVILS_PLAN_URL =
  'https://www.netflix.com/title/81653386?utm_source=kakomi&utm_medium=web&utm_campaign=about';

export function AboutClient() {
  return (
    <NavShell back="/">
      <div className="flex items-start justify-center pt-6 pb-12 px-6">
        <div className="max-w-measure w-full flex flex-col gap-8">

          <ScreenHead eyebrow="About">Built for the love of it</ScreenHead>

          <div className="flex flex-col gap-3 -mt-2">
            <p className="type-body text-ink">
              Kakomi is a free place to play wall go online, the territory game from{' '}
              <ExternalLink href={DEVILS_PLAN_URL}>The Devil&apos;s Plan</ExternalLink>.
            </p>
            <TextLink href="/rules" arrow="forward">how wall go works</TextLink>
          </div>

          <div className="flex flex-col gap-10">
            {/* Origin story */}
            <div className="flex flex-col gap-3">
              <h2 className="type-title text-ink">How it started</h2>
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
              <h2 className="type-title text-ink">The AI</h2>
              <div className="type-body text-ink flex flex-col gap-3">
                <p>
                  I wanted to see if the approach behind AlphaGo Zero, self-play and neural
                  networks, could produce a strong wall go player. The AI trains against itself
                  and improves over time.
                </p>
                <p>
                  The model is still training. The expert bot you play today is the latest
                  model from that training, and it is updated as training makes it stronger.
                  It already plays a real game.
                </p>
              </div>
            </div>

            {/* Support */}
            <div className="flex flex-col gap-3 border-t border-hair pt-8">
              <h2 className="type-headline text-ink">{withStop('Support kakomi')}</h2>
              <p className="type-body text-ink">
                Kakomi is free, with no ads and no paywalls. If you enjoy playing and want to
                say thanks, you can do it on ko-fi.
              </p>
              <div className="mt-1">
                <ExternalLink href={KOFI_URL}>support kakomi on ko-fi</ExternalLink>
              </div>
            </div>

            {/* Footer */}
            <div className="flex flex-col items-start gap-3">
              <TextLink href="/privacy" arrow="forward">privacy</TextLink>
              <p className="type-label text-faded">© vibed by Damo</p>
            </div>
          </div>

        </div>
      </div>
    </NavShell>
  );
}
