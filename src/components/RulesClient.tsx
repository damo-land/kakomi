'use client';

import { NavShell } from '@/components/NavShell';
import { ExternalLink } from '@/components/brand/TextLink';
import { ScreenHead } from '@/components/brand/ScreenHead';

const DEVILS_PLAN_URL =
  'https://www.netflix.com/title/81653386?utm_source=kakomi&utm_medium=web&utm_campaign=rules';

/**
 * The full-page ruleset (A5.8): eyebrow, headline, the eight rule sections.
 * Shared by the Next `/rules` route (which adds SEO metadata and JSON-LD around
 * it) and the SPA `/rules` route.
 */
export function RulesClient() {
  return (
    <NavShell back="/">
      <div className="flex items-start justify-center pt-6 pb-16 px-6">
        <div className="max-w-measure w-full flex flex-col gap-8">

          {/* Header */}
          <div className="flex flex-col gap-5">
            <ScreenHead eyebrow="The rules">How wall go works</ScreenHead>
            <p className="type-body text-ink">
              Wall Go (벽바둑) is a 2 to 4 player territory game on a 7×7 board, the game from <ExternalLink href={DEVILS_PLAN_URL}>The Devil&apos;s Plan</ExternalLink>. Here is the full ruleset.
            </p>
          </div>

          <div className="flex flex-col gap-6 type-body text-ink">
            <section>
              <h2 className="type-title text-ink mb-2">Objective</h2>
              <p>Move your stones and build walls to enclose <strong>territory</strong>: areas containing only your stones. The player with the most territory wins.</p>
            </section>

            <section>
              <h2 className="type-title text-ink mb-2">Setup</h2>
              <ul className="list-disc ml-5 space-y-1.5">
                <li>The board is 7×7 with 2 to 4 players</li>
                <li>Each player starts with stones in fixed corner positions</li>
                <li>Additional stones are placed in a <strong>snake draft</strong> (1-2-2-1) to balance the advantage of placing first</li>
                <li>After placement, the player who <strong>did not place last</strong> moves first</li>
              </ul>
            </section>

            <section>
              <h2 className="type-title text-ink mb-2">Each turn</h2>
              <ol className="list-decimal ml-5 space-y-2">
                <li>
                  <strong>Select</strong> one of your stones
                </li>
                <li>
                  <strong>Move</strong> 0, 1, or 2 steps
                  <ul className="list-disc ml-5 mt-1 space-y-0.5">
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
              <h2 className="type-title text-ink mb-2">Walls</h2>
              <ul className="list-disc ml-5 space-y-1.5">
                <li>Walls are <strong>permanent</strong> once placed</li>
                <li>Walls cannot be placed on the board&apos;s outer edge: the edge already acts as a natural wall</li>
                <li>You may wall in an opponent&apos;s stone; trapping is legal</li>
                <li>Walls appear as coloured borders matching the player who placed them</li>
              </ul>
            </section>

            <section>
              <h2 className="type-title text-ink mb-2">Match end</h2>
              <p>The match ends when every empty cell on the board belongs to a player&apos;s territory: all space is claimed.</p>
            </section>

            <section>
              <h2 className="type-title text-ink mb-2">Scoring</h2>
              <ul className="list-disc ml-5 space-y-1.5">
                <li>Each territory cell = <strong>1 point</strong></li>
                <li>Highest total score wins</li>
                <li>If tied: player with the <strong>largest single territory</strong> wins</li>
                <li>If still tied: draw</li>
              </ul>
            </section>

            <section>
              <h2 className="type-title text-ink mb-2">Handicap</h2>
              <ul className="list-disc ml-5 space-y-1.5">
                <li>A <strong>territory bonus</strong> can be given to any player to balance skill differences</li>
                <li>The bonus points are added to that player&apos;s final score</li>
                <li>All players still have the same stones, moves, and walls</li>
              </ul>
            </section>

            <section>
              <h2 className="type-title text-ink mb-2">Time limit</h2>
              <p>Pick rapid (15 seconds a turn), relaxed (40 seconds) or no clock when you set up a match. In a local match, running out of time makes a random move and wall for you. Online, running out of time loses the match.</p>
            </section>

            <section>
              <h2 className="type-title text-ink mb-2">Bot opponent</h2>
              <p>Pick a level next to the board before your first move, or set any seat to a bot from new match. Beginner and advanced search for moves that win territory and keep stones mobile. Expert is a neural network that learned by playing against itself.</p>
            </section>
          </div>

        </div>
      </div>
    </NavShell>
  );
}
