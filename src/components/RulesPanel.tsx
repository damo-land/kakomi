'use client';

import { Sheet } from './brand/Sheet';
import { withStop } from './brand/Stop';
import { TextButton } from './brand/TextLink';

interface RulesPanelProps {
  open: boolean;
  onClose: () => void;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-hair pt-4 mt-4 first:border-t-0 first:pt-0 first:mt-0">
      <h3 className="type-title text-ink mb-1.5">{title}</h3>
      <div className="text-sm leading-6 text-faded space-y-2">{children}</div>
    </section>
  );
}

export function RulesPanel({ open, onClose }: RulesPanelProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      ariaLabel="Game rules"
      title={withStop('How wall go works')}
    >
      <div className="max-h-[65dvh] overflow-y-auto scrollbar-subtle pr-1">
        <Section title="Objective">
          <p>Move your stones and build walls to enclose territory: areas that contain only your stones. The most territory wins.</p>
        </Section>

        <Section title="Setup">
          <p>The board is 7×7, for 2 to 4 players. Each player starts with stones in fixed corner positions; the rest are placed in a snake draft (1-2-2-1) to balance going first. After placement, the player who did not place last moves first.</p>
        </Section>

        <Section title="Each turn">
          <p>Select one of your stones, move it 0, 1 or 2 steps (up, down, left or right; never through walls or other stones), then build a wall on any open side of the square you land on.</p>
        </Section>

        <Section title="Walls">
          <p>Walls are permanent. They cannot sit on the board&apos;s outer edge, which already acts as a wall. Walling in an opponent&apos;s stone is legal. Each wall shows its builder&apos;s colour.</p>
        </Section>

        <Section title="Match end">
          <p>The match ends when every empty cell belongs to someone&apos;s territory: all space is claimed.</p>
        </Section>

        <Section title="Scoring">
          <p>Each territory cell scores one point; the highest total wins. Ties go to the largest single territory, and if still level the match is a draw.</p>
        </Section>

        <Section title="Handicap">
          <p>A territory bonus can be given to any player to balance skill. The bonus is added to that player&apos;s final score; stones, moves and walls stay the same for everyone.</p>
        </Section>

        <Section title="Time limit">
          <p>Configurable per match. If time runs out, a random move and wall are played for you.</p>
        </Section>

        <Section title="The bot">
          <p>Any seat can be a bot, set up in the new match sheet. It judges moves on territory, mobility and influence. The clock pauses on bot turns.</p>
        </Section>
      </div>

      <div className="pt-5">
        <TextButton onClick={onClose}>close the rules</TextButton>
      </div>
    </Sheet>
  );
}
