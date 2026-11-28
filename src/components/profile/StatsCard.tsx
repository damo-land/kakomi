'use client';

import type { Rating } from '@/lib/supabase/types';

interface StatsCardProps {
  rating: Rating | undefined;
}

/** Open stat band (A5.9): big tabular numbers, micro labels, cells divided
 *  by one vertical hairline. No card, no rule above. */
export function StatsCard({ rating }: StatsCardProps) {
  if (!rating) {
    return <p className="type-body text-faded">No rated games yet. Finish a match against the bot or online to start one.</p>;
  }

  const totalGames = rating.games_played;
  const winRate = totalGames > 0 ? Math.round((rating.wins / totalGames) * 100) : 0;

  return (
    <div className="grid grid-cols-[max-content_max-content] sm:grid-cols-4 gap-y-5">
      <StatItem
        label="rating"
        value={Math.round(rating.rating).toString()}
        subtext={`±${Math.round(rating.rd)}`}
        divider="none"
      />
      <StatItem label="games" value={totalGames.toString()} divider="always" />
      <StatItem label="record" value={`${rating.wins}-${rating.losses}-${rating.draws}`} divider="sm" />
      <StatItem label="win rate" value={`${winRate}%`} divider="always" />
    </div>
  );
}

/** The vertical hairline only sits between cells in the same row: 2×2 on
 *  phones (cells 2 and 4), four across from `sm` (every cell but the first).
 *  On phones the columns size to their numbers, so a record like 120-11-0
 *  never breaks mid-number on a narrow screen. */
const DIVIDER = {
  none: '',
  always: 'border-l border-hair pl-5',
  sm: 'sm:border-l sm:border-hair sm:pl-5',
} as const;

function StatItem({ label, value, subtext, divider }: {
  label: string;
  value: string;
  subtext?: string;
  divider: keyof typeof DIVIDER;
}) {
  return (
    <div className={`flex flex-col gap-1 pr-5 ${DIVIDER[divider]}`}>
      <span className="type-num text-[28px] leading-8 text-ink whitespace-nowrap">
        {value}
        {subtext && <span className="type-label text-faded font-normal ml-1 whitespace-nowrap">{subtext}</span>}
      </span>
      <span className="type-micro text-faded">{label}</span>
    </div>
  );
}
