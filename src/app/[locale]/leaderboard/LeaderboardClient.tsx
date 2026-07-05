'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { createClient } from '@/lib/supabase/client';
import { NavShell } from '@/components/NavShell';
import { Spinner } from '@/components/Spinner';
import { ScreenHead } from '@/components/brand/ScreenHead';
import { LOCALE_META } from '@/i18n/locales';
import type { Locale } from '@/i18n/routing';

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

export function LeaderboardClient() {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const boardSize = 7;
  const [loading, setLoading] = useState(true);
  const dateLocale = LOCALE_META[useLocale() as Locale].dateLocale;

  useEffect(() => {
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
      <div className="max-w-2xl mx-auto px-6 py-10 flex flex-col gap-7">
        <ScreenHead
          eyebrow={`Current season · ${new Date().toLocaleDateString(dateLocale, { month: 'long', year: 'numeric' })}`}
          punctuation="none"
        >
          Who&apos;s ahead?
        </ScreenHead>

        {loading ? (
          <div className="flex justify-center py-12"><Spinner /></div>
        ) : entries.length === 0 ? (
          <p className="type-body text-faded">No rated matches yet. The first game starts the table.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="text-left type-micro text-faded font-semibold pr-3 pb-2.5 w-10">#</th>
                  <th className="text-left type-micro text-faded font-semibold px-3 pb-2.5">Player</th>
                  <th className="text-right type-micro text-faded font-semibold px-3 pb-2.5">Rating</th>
                  <th className="text-right type-micro text-faded font-semibold px-3 pb-2.5 hidden sm:table-cell">Games</th>
                  <th className="text-right type-micro text-faded font-semibold pl-3 pb-2.5 hidden sm:table-cell">W/L/D</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry, index) => (
                  <tr key={entry.user_id} className="border-t border-hair">
                    <td className="pr-3 py-3.5">
                      <span className={`type-num text-sm ${index === 0 ? 'text-prime' : index < 3 ? 'text-ink' : 'text-faded'}`}>
                        {index + 1}
                      </span>
                    </td>
                    <td className="px-3 py-3.5">
                      <Link
                        href={`/profile/${entry.profiles.username}`}
                        className="text-[15px] font-medium text-ink underline decoration-1 underline-offset-4 decoration-transparent hover:decoration-current transition-colors"
                      >
                        {entry.profiles.display_name || entry.profiles.username}
                      </Link>
                    </td>
                    <td className="px-3 py-3.5 text-right whitespace-nowrap">
                      <span className="type-num text-[17px] text-ink">{Math.round(entry.rating)}</span>
                      <span className="type-label text-faded ml-1">±{Math.round(entry.rd)}</span>
                    </td>
                    <td className="px-3 py-3.5 text-right type-num text-sm text-faded hidden sm:table-cell">
                      {entry.games_played}
                    </td>
                    <td className="pl-3 py-3.5 text-right type-num text-sm text-faded hidden sm:table-cell">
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
