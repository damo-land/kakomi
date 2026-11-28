'use client';

import { useEffect, useState } from 'react';
import { useLocale } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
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
  const { user } = useAuth();
  const router = useRouter();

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
      <div className="mx-auto max-w-measure box-content px-6 pt-6 md:pt-10 pb-10 flex flex-col gap-7">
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
                {entries.map((entry, index) => {
                  const href = `/profile/${entry.profiles.username}`;
                  const isYou = entry.user_id === user?.id;
                  return (
                    <tr
                      key={entry.user_id}
                      // The whole row opens the profile (D8). The name stays a real
                      // link for keyboards and screen readers; a click on it is left
                      // to the link so it does not navigate twice.
                      onClick={e => {
                        if ((e.target as HTMLElement).closest('a')) return;
                        router.push(href);
                      }}
                      className="group border-t border-hair cursor-pointer hover:bg-wash transition-colors"
                    >
                      <td className="pr-3 py-3.5">
                        <span className={`type-label tabular-nums ${index === 0 ? 'text-prime' : index < 3 ? 'text-ink' : 'text-faded'}`}>
                          {index + 1}
                        </span>
                      </td>
                      <td className="px-3 py-3.5">
                        <Link
                          href={href}
                          className="text-base font-medium text-ink underline decoration-1 underline-offset-4 decoration-transparent group-hover:decoration-current transition-colors"
                        >
                          {entry.profiles.display_name || entry.profiles.username}
                        </Link>
                        {isYou && <span className="text-base text-faded"> · you</span>}
                      </td>
                      <td className="px-3 py-3.5 text-right whitespace-nowrap">
                        <span className="type-num text-[20px] leading-[26px] text-ink">{Math.round(entry.rating)}</span>
                        <span className="type-label text-faded ml-1">±{Math.round(entry.rd)}</span>
                      </td>
                      <td className="px-3 py-3.5 text-right type-label tabular-nums text-faded hidden sm:table-cell">
                        {entry.games_played}
                      </td>
                      <td className="pl-3 py-3.5 text-right type-label tabular-nums text-faded hidden sm:table-cell">
                        {entry.wins}/{entry.losses}/{entry.draws}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </NavShell>
  );
}
