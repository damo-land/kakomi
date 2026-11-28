'use client';

import { useActiveMatches, type ActiveMatch } from '@/hooks/useActiveMatches';
import { WordChoice } from './NewGameDialog';
import { TextButton, TextLink } from './brand/TextLink';
import type { AIDifficulty } from '@/lib/types';

const LEVELS: { value: AIDifficulty; line: string }[] = [
  { value: 'beginner', line: 'Learning the game. Leaves gaps.' },
  { value: 'advanced', line: 'Solid play. Punishes loose walls.' },
  { value: 'expert', line: 'The trained AI. Plays to win.' },
];

function matchLabel(m: ActiveMatch): string {
  // A full game stays `waiting` until placement ends, so count the seats.
  if (m.status === 'waiting' && m.filled < m.playerCount) return 'waiting for players';
  return m.opponents.length > 0 ? `resume vs ${m.opponents.join(', ')}` : 'resume your online match';
}

/**
 * Starting something else, kept apart from the match itself (top of the
 * column on desktop, under the players on phones): `new match` opens the
 * setup sheet (opponents, players, clock, handicap), `play online` opens it
 * on online, and any online match in progress is one tap away.
 */
export function MatchLinks({ onSetup }: { onSetup: (mode: 'local' | 'online') => void }) {
  const matches = useActiveMatches();
  return (
    <div className="flex flex-col gap-2.5 w-full">
      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-2">
        <TextButton onClick={() => onSetup('local')} arrow="forward">new match</TextButton>
        <TextButton onClick={() => onSetup('online')} arrow="forward">play online</TextButton>
        <TextLink href="/rules" arrow="forward">rules</TextLink>
      </div>
      {matches.map(m => (
        <TextLink key={m.id} href={`/play/${m.id}`} arrow="forward">{matchLabel(m)}</TextLink>
      ))}
    </div>
  );
}

/** Before the first stone of a 1 vs 1 bot match: pick the bot's level. */
export function BotLevelChoice({ level, onLevel }: { level: AIDifficulty; onLevel: (level: AIDifficulty) => void }) {
  const current = LEVELS.find(l => l.value === level) ?? LEVELS[1];
  return (
    <div className="flex flex-col gap-1.5 w-full">
      <span className="type-micro text-faded">Bot</span>
      <WordChoice
        options={LEVELS.map(l => ({ value: l.value, label: l.value }))}
        value={level}
        onChange={onLevel}
      />
      <p className="type-label text-faded">{current.line}</p>
    </div>
  );
}
