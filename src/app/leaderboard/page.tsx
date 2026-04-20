'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { NavShell } from '@/components/NavShell';

interface LeaderboardEntry {
  user_id: string;
  rating: number;
  rd: number;
  games_played: number;
  wins: number;
  losses: number;
  draws: number;
  profiles: { username: string; display_name: string | null };
}

export default function LeaderboardPage() {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [boardSize, setBoardSize] = useState(7);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const supabase = createClient();

    supabase
      .from('ratings')
      .select('user_id, rating, rd, games_played, wins, losses, draws, profiles(username, display_name)')
      .eq('board_size', boardSize)
      .gte('games_played', 1)
      .order('rating', { ascending: false })
      .limit(100)
      .then(({ data, error }: { data: unknown; error: unknown }) => {
        if (error) console.error('[Leaderboard] fetch error:', error);
        setEntries((data as unknown as LeaderboardEntry[]) || []);
        setLoading(false);
      });
  }, [boardSize]);

  return (
    <NavShell>
      <div className="max-w-2xl mx-auto px-6 py-8 flex flex-col gap-6">
        <div>
          <span className="font-mono text-[11px] tracking-[0.14em] uppercase text-ink-3">Current season · {new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</span>
          <h1 className="text-[28px] leading-[36px] font-serif font-medium tracking-tight text-ink-1 mt-1">Leaderboard</h1>
        </div>

        {/* Board size tabs */}
        <div className="flex gap-2">
          {[7, 9, 13].map(size => (
            <button
              key={size}
              onClick={() => setBoardSize(size)}
              className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition-all cursor-pointer border ${
                boardSize === size
                  ? 'bg-surface-overlay text-ink-1 border-ink-rule-strong'
                  : 'bg-surface-base text-ink-3 border-ink-rule hover:text-ink-1 hover:border-ink-rule-strong'
              }`}
            >
              {size} × {size}
            </button>
          ))}
        </div>

        {loading ? (
          <p className="text-ink-4 text-center py-8">Loading...</p>
        ) : entries.length === 0 ? (
          <div className="bg-surface-raised rounded-2xl border border-ink-rule p-8 text-center">
            <p className="text-[15px] leading-[23px] text-ink-2">No rated matches at this board size yet.</p>
          </div>
        ) : (
          <div className="bg-surface-raised rounded-2xl border border-ink-rule overflow-hidden">
            <table className="w-full">
              <thead>
                <tr className="border-b border-ink-rule">
                  <th className="text-left font-mono text-[11px] tracking-[0.14em] uppercase text-ink-4 font-normal px-4 py-4 w-12">#</th>
                  <th className="text-left font-mono text-[11px] tracking-[0.14em] uppercase text-ink-4 font-normal px-4 py-4">Player</th>
                  <th className="text-right font-mono text-[11px] tracking-[0.14em] uppercase text-ink-4 font-normal px-4 py-4">Rating</th>
                  <th className="text-right font-mono text-[11px] tracking-[0.14em] uppercase text-ink-4 font-normal px-4 py-4 hidden sm:table-cell">Games</th>
                  <th className="text-right font-mono text-[11px] tracking-[0.14em] uppercase text-ink-4 font-normal px-4 py-4 hidden sm:table-cell">W/L/D</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry, index) => (
                  <tr
                    key={entry.user_id}
                    className={`border-b border-ink-rule/30 last:border-0 hover:bg-surface-raised transition-colors ${
                      index < 3 ? `border-l-2 ${index === 0 ? 'border-l-accent' : 'border-l-accent-dim'}` : ''
                    }`}
                  >
                    <td className="px-4 py-4 text-sm font-mono tabular-nums">
                      {index < 3 ? (
                        <span className={`${index === 0 ? 'text-accent' : 'text-accent-dim'} font-serif text-2xl font-medium`}>
                          {index + 1}
                        </span>
                      ) : (
                        <span className="text-ink-4">{index + 1}</span>
                      )}
                    </td>
                    <td className="px-4 py-4">
                      <Link
                        href={`/profile/${entry.profiles.username}`}
                        className="text-[15px] leading-[23px] font-medium text-ink-1 hover:text-accent transition-colors"
                      >
                        {entry.profiles.display_name || entry.profiles.username}
                      </Link>
                    </td>
                    <td className="px-4 py-4 text-right">
                      <span className="text-[15px] leading-[23px] font-bold font-mono tabular-nums text-ink-1">{Math.round(entry.rating)}</span>
                      <span className="text-xs text-ink-4 ml-1">±{Math.round(entry.rd)}</span>
                    </td>
                    <td className="px-4 py-4 text-right text-sm font-mono tabular-nums text-ink-3 hidden sm:table-cell">
                      {entry.games_played}
                    </td>
                    <td className="px-4 py-4 text-right text-sm font-mono tabular-nums text-ink-3 hidden sm:table-cell">
                      {entry.wins}/{entry.losses}/{entry.draws}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </NavShell>
  );
}
