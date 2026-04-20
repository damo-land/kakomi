'use client';

import { useState } from 'react';
import { NavShell } from '@/components/NavShell';
import { ExternalLink } from 'react-feather';

const KOFI_URL = 'https://ko-fi.com/kakomi_wall_go';

type Tab = 'story' | 'rules';

export default function AboutPage() {
  const [tab, setTab] = useState<Tab>('story');

  return (
    <NavShell>
      <div className="flex items-start justify-center py-16 px-6">
        <div className="max-w-xl w-full flex flex-col gap-8">

          {/* Header */}
          <div>
            <div className="flex items-center gap-3 mb-4">
              <span className="font-serif text-accent text-[56px] leading-none">囲</span>
              <h1 className="font-serif text-ink-1 text-[40px] leading-[52px] font-medium tracking-tight">Kakomi</h1>
            </div>
            <p className="text-ink-1 text-[15px] leading-[23px]">
              A free platform for playing Wall Go online — the territory game inspired by <a href="https://www.netflix.com/title/81653386?utm_source=kakomi&utm_medium=web&utm_campaign=about" target="_blank" rel="noopener noreferrer" className="text-accent hover:text-accent-dim transition-colors">The Devil&apos;s Plan</a>.
            </p>
          </div>

          {/* Tab toggle */}
          <div className="flex gap-1 p-1 rounded-lg bg-surface-void border border-ink-rule">
            <button
              onClick={() => setTab('story')}
              className={`flex-1 px-4 py-2 rounded-md text-[13px] leading-[20px] font-medium transition-colors cursor-pointer ${
                tab === 'story'
                  ? 'bg-surface-raised text-ink-1'
                  : 'text-ink-3 hover:text-ink-1'
              }`}
            >
              Story
            </button>
            <button
              onClick={() => setTab('rules')}
              className={`flex-1 px-4 py-2 rounded-md text-[13px] leading-[20px] font-medium transition-colors cursor-pointer ${
                tab === 'rules'
                  ? 'bg-surface-raised text-ink-1'
                  : 'text-ink-3 hover:text-ink-1'
              }`}
            >
              Rules
            </button>
          </div>

          {tab === 'story' ? (
            <div className="flex flex-col gap-10">
              {/* Origin story */}
              <div className="flex flex-col gap-3">
                <h2 className="font-mono text-[13px] leading-[20px] font-medium tracking-[0.14em] uppercase text-accent-dim">How it started</h2>
                <div className="text-ink-1 text-[15px] leading-[23px] flex flex-col gap-3">
                  <p>
                    I&apos;m Damo. I play Go and have followed Lee Sedol&apos;s career for years. When he appeared on <a href="https://www.netflix.com/title/81653386?utm_source=kakomi&utm_medium=web&utm_campaign=about" target="_blank" rel="noopener noreferrer" className="text-accent hover:text-accent-dim transition-colors">The Devil&apos;s Plan</a>, I watched the show. He left early, but I stayed — and the Wall Go game caught my attention. I&apos;d never seen it before.
                  </p>
                  <p>
                    I looked for somewhere to play it online. A few existed, but none had a strong AI opponent or enough players for a real match. So I built my own.
                  </p>
                </div>
              </div>

              {/* AI */}
              <div className="flex flex-col gap-3">
                <h2 className="font-mono text-[13px] leading-[20px] font-medium tracking-[0.14em] uppercase text-accent-dim">The AI</h2>
                <div className="text-ink-1 text-[15px] leading-[23px] flex flex-col gap-3">
                  <p>
                    I wanted to see if the approach behind AlphaGo Zero — self-play and neural networks — could produce a strong Wall Go player. The AI trains against itself and improves over time.
                  </p>
                  <p>
                    The model is still training. The &ldquo;expert&rdquo; difficulty you can play against today is an early checkpoint — a test of the approach, not the finished product. Training takes compute I don&apos;t have much of, so progress is slow. But it plays a real game already, and it will keep getting stronger.
                  </p>
                </div>
              </div>

              {/* Support */}
              <div className="flex flex-col gap-4 p-6 rounded-xl bg-surface-void border border-ink-rule">
                <div className="flex flex-col gap-2">
                  <h2 className="font-serif text-ink-1 text-[28px] leading-[36px] font-medium tracking-tight">Keep Kakomi running</h2>
                  <p className="text-ink-1 text-[15px] leading-[23px]">
                    Kakomi is free, with no ads and no paywalls. Servers, the database, and AI training cost around $30 a month. If you enjoy playing, consider helping cover that.
                  </p>
                </div>

                <a
                  href={KOFI_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-[15px] font-bold bg-accent text-surface-void hover:brightness-110 shadow-lg shadow-accent/20 transition-all cursor-pointer active:scale-95"
                >
                  Support on Ko-fi <ExternalLink size={16} />
                </a>

                <p className="text-ink-3 text-[13px] leading-[20px] text-center">
                  One-time or monthly. Every contribution goes directly to hosting and compute.
                </p>
              </div>

              {/* Footer */}
              <p className="text-ink-3 text-[13px] leading-[20px] text-center">
                Built with Next.js, Supabase, and too many late nights.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-6 text-[15px] leading-[23px] text-ink-1">
              <section>
                <h3 className="font-semibold text-[20px] leading-[26px] text-ink-1 mb-2">Objective</h3>
                <p>Move your stones and build walls to carve out <strong>territory</strong> — enclosed areas containing only your stones. The player with the most territory wins.</p>
              </section>

              <section>
                <h3 className="font-semibold text-[20px] leading-[26px] text-ink-1 mb-2">Setup</h3>
                <ul className="list-disc ml-5 space-y-1.5">
                  <li>Choose a board size (7x7, 9x9, or 13x13) and 2 to 4 players</li>
                  <li>Each player starts with stones in fixed corner positions</li>
                  <li>Additional stones are placed in a <strong>snake draft</strong> (1-2-2-1) to balance the advantage of placing first</li>
                  <li>After placement, the player who <strong>did not place last</strong> moves first</li>
                </ul>
              </section>

              <section>
                <h3 className="font-semibold text-[20px] leading-[26px] text-ink-1 mb-2">Each turn</h3>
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
                <h3 className="font-semibold text-[20px] leading-[26px] text-ink-1 mb-2">Walls</h3>
                <ul className="list-disc ml-5 space-y-1.5">
                  <li>Walls are <strong>permanent</strong> once placed</li>
                  <li>Walls cannot be placed on the board&apos;s outer edge — the edge already acts as a natural wall</li>
                  <li>You may wall in an opponent&apos;s stone — trapping is legal</li>
                  <li>Walls appear as coloured borders matching the player who placed them</li>
                </ul>
              </section>

              <section>
                <h3 className="font-semibold text-[20px] leading-[26px] text-ink-1 mb-2">Match end</h3>
                <p>The match ends when every empty cell on the board belongs to a player&apos;s territory — all space is claimed.</p>
              </section>

              <section>
                <h3 className="font-semibold text-[20px] leading-[26px] text-ink-1 mb-2">Scoring</h3>
                <ul className="list-disc ml-5 space-y-1.5">
                  <li>Each territory cell = <strong>1 point</strong></li>
                  <li>Highest total score wins</li>
                  <li>If tied: player with the <strong>largest single territory</strong> wins</li>
                  <li>If still tied: draw</li>
                </ul>
              </section>

              <section>
                <h3 className="font-semibold text-[20px] leading-[26px] text-ink-1 mb-2">Handicap</h3>
                <ul className="list-disc ml-5 space-y-1.5">
                  <li>A <strong>territory bonus</strong> can be given to any player to balance skill differences</li>
                  <li>The bonus points are added to that player&apos;s final score</li>
                  <li>All players still have the same stones, moves, and walls</li>
                </ul>
              </section>

              <section>
                <h3 className="font-semibold text-[20px] leading-[26px] text-ink-1 mb-2">Time limit</h3>
                <p>Configurable per match. If time runs out, a random move and wall placement are made automatically.</p>
              </section>

              <section>
                <h3 className="font-semibold text-[20px] leading-[26px] text-ink-1 mb-2">AI opponent</h3>
                <p>Any player can be set to AI in the new match dialog. The AI evaluates moves based on territory control, stone mobility, and board influence. The timer is paused during AI turns.</p>
              </section>
            </div>
          )}

        </div>
      </div>
    </NavShell>
  );
}
