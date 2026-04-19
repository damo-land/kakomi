'use client';

import type { Rating } from '@/lib/supabase/types';

interface StatsCardProps {
  rating: Rating | undefined;
}

export function StatsCard({ rating }: StatsCardProps) {
  if (!rating) {
    return (
      <div className="bg-zinc-900 rounded-2xl border border-zinc-700/50 p-5">
        <p className="text-sm text-zinc-500">No rated games played at this board size yet.</p>
      </div>
    );
  }

  const totalGames = rating.games_played;
  const winRate = totalGames > 0 ? ((rating.wins / totalGames) * 100).toFixed(1) : '0';

  return (
    <div className="bg-zinc-900 rounded-2xl border border-zinc-700/50 p-5">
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
      <span className="text-xs text-zinc-500 uppercase tracking-wide">{label}</span>
      <span className={`text-lg font-bold ${highlight ? 'text-indigo-300' : 'text-zinc-200'}`}>
        {value}
        {subtext && <span className="text-xs font-normal text-zinc-500 ml-1">{subtext}</span>}
      </span>
    </div>
  );
}
