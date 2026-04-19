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
      .gte('games_played', 5)
      .order('rating', { ascending: false })
      .limit(100)
      .then(({ data }: { data: unknown }) => {
        setEntries((data as unknown as LeaderboardEntry[]) || []);
        setLoading(false);
      });
  }, [boardSize]);

  return (
    <NavShell>
      <div className="max-w-2xl mx-auto px-6 py-8 flex flex-col gap-6">
        <h1 className="text-2xl font-extrabold tracking-tight text-zinc-100">Leaderboard</h1>

        {/* Board size tabs */}
        <div className="flex gap-2">
          {[7, 9, 13].map(size => (
            <button
              key={size}
              onClick={() => setBoardSize(size)}
              className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition-all cursor-pointer border ${
                boardSize === size
                  ? 'bg-zinc-700/50 text-zinc-200 border-zinc-600'
                  : 'bg-zinc-800/50 text-zinc-500 border-zinc-700/40 hover:text-zinc-300 hover:border-zinc-600'
              }`}
            >
              {size} × {size}
            </button>
          ))}
        </div>

        {loading ? (
          <p className="text-zinc-500 text-center py-8">Loading...</p>
        ) : entries.length === 0 ? (
          <div className="bg-zinc-900 rounded-2xl border border-zinc-700/50 p-8 text-center">
            <p className="text-zinc-500">No players with 5+ rated games yet.</p>
          </div>
        ) : (
          <div className="bg-zinc-900 rounded-2xl border border-zinc-700/50 overflow-hidden">
            <table className="w-full">
              <thead>
                <tr className="border-b border-zinc-700/50">
                  <th className="text-left text-xs text-zinc-500 font-normal px-4 py-3 w-12">#</th>
                  <th className="text-left text-xs text-zinc-500 font-normal px-4 py-3">Player</th>
                  <th className="text-right text-xs text-zinc-500 font-normal px-4 py-3">Rating</th>
                  <th className="text-right text-xs text-zinc-500 font-normal px-4 py-3 hidden sm:table-cell">Games</th>
                  <th className="text-right text-xs text-zinc-500 font-normal px-4 py-3 hidden sm:table-cell">W/L/D</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry, index) => (
                  <tr
                    key={entry.user_id}
                    className="border-b border-zinc-700/20 last:border-0 hover:bg-zinc-800/50 transition-colors"
                  >
                    <td className="px-4 py-3 text-sm text-zinc-500 font-mono">
                      {index < 3 ? (
                        <span className={
                          index === 0 ? 'text-amber-400 font-bold' :
                          index === 1 ? 'text-zinc-300 font-bold' :
                          'text-amber-700 font-bold'
                        }>
                          {index + 1}
                        </span>
                      ) : (
                        index + 1
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/profile/${entry.profiles.username}`}
                        className="text-sm font-medium text-zinc-200 hover:text-zinc-100 transition-colors"
                      >
                        {entry.profiles.display_name || entry.profiles.username}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className="text-sm font-bold text-zinc-200">{Math.round(entry.rating)}</span>
                      <span className="text-xs text-zinc-600 ml-1">±{Math.round(entry.rd)}</span>
                    </td>
                    <td className="px-4 py-3 text-right text-sm text-zinc-400 hidden sm:table-cell">
                      {entry.games_played}
                    </td>
                    <td className="px-4 py-3 text-right text-sm text-zinc-400 hidden sm:table-cell">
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
