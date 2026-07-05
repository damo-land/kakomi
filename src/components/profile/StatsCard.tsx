'use client';

import type { Rating } from '@/lib/supabase/types';

interface StatsCardProps {
  rating: Rating | undefined;
}

/** Open stat band (A5.9): big tabular numbers, micro labels, cells divided
 *  by one vertical hairline. No card, no rule above. */
export function StatsCard({ rating }: StatsCardProps) {
  if (!rating) {
    return <p className="type-body text-faded">No rated games yet. Play online to start a rating.</p>;
  }

  const totalGames = rating.games_played;
  const winRate = totalGames > 0 ? Math.round((rating.wins / totalGames) * 100) : 0;

  return (
    <div className="flex flex-wrap">
      <StatItem
        label="rating"
        value={Math.round(rating.rating).toString()}
        subtext={`±${Math.round(rating.rd)}`}
        first
      />
      <StatItem label="games" value={totalGames.toString()} />
      <StatItem label="record" value={`${rating.wins}-${rating.losses}-${rating.draws}`} />
      <StatItem label="win rate" value={`${winRate}%`} />
    </div>
  );
}

function StatItem({ label, value, subtext, first }: {
  label: string;
  value: string;
  subtext?: string;
  first?: boolean;
}) {
  return (
    <div className={`flex flex-col gap-1 pr-5 ${first ? '' : 'border-l border-hair pl-5'}`}>
      <span className="type-num text-[28px] leading-8 text-ink">
        {value}
        {subtext && <span className="type-label text-faded font-normal ml-1">{subtext}</span>}
      </span>
      <span className="type-micro text-faded">{label}</span>
    </div>
  );
}
