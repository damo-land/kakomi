'use client';

import type { Rating } from '@/lib/supabase/types';

interface StatsCardProps {
  rating: Rating | undefined;
}

export function StatsCard({ rating }: StatsCardProps) {
  if (!rating) {
    return (
      <div className="bg-surface-raised rounded-2xl border border-ink-rule p-5">
        <p className="text-sm text-ink-3">No rated games played at this board size yet.</p>
      </div>
    );
  }

  const totalGames = rating.games_played;
  const winRate = totalGames > 0 ? ((rating.wins / totalGames) * 100).toFixed(1) : '0';

  return (
    <div className="bg-surface-raised rounded-2xl border border-ink-rule p-5">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <StatItem
          label="Rating"
          value={Math.round(rating.rating).toString()}
          subtext={`±${Math.round(rating.rd)}`}
          highlight
        />
        <StatItem
          label="Games"
          value={totalGames.toString()}
        />
        <StatItem
          label="Record"
          value={`${rating.wins}W ${rating.losses}L ${rating.draws}D`}
        />
        <StatItem
          label="Win rate"
          value={`${winRate}%`}
        />
      </div>
    </div>
  );
}

function StatItem({ label, value, subtext, highlight }: {
  label: string;
  value: string;
  subtext?: string;
  highlight?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="font-mono text-[11px] tracking-[0.14em] uppercase text-ink-3">{label}</span>
      <span className={`text-lg font-bold font-mono tabular-nums ${highlight ? 'text-accent' : 'text-ink-1'}`}>
        {value}
        {subtext && <span className="text-xs font-normal text-ink-4 ml-1">{subtext}</span>}
      </span>
    </div>
  );
}
