'use client';

import Link from 'next/link';
import { useLocale } from 'next-intl';
import { LOCALE_META } from '@/i18n/locales';
import type { Locale } from '@/i18n/routing';
import type { GameRecord } from '@/lib/supabase/types';

interface GameHistoryProps {
  games: GameRecord[];
  userId: string;
}

/** Match record: hairline rows. Results are words; only the score is big. */
export function GameHistory({ games, userId }: GameHistoryProps) {
  const dateLocale = LOCALE_META[useLocale() as Locale].dateLocale;
  if (games.length === 0) {
    return <p className="type-body text-faded">No games yet.</p>;
  }

  return (
    <div className="flex flex-col">
      <h3 className="type-micro text-faded pb-2">Games</h3>
      {games.map(game => {
        const isPlayerR = game.player_r === userId;
        const myColor = isPlayerR ? 'R' : 'B';
        const myScore = game.final_scores?.[myColor] ?? 0;
        const opponentColor = isPlayerR ? 'B' : 'R';
        const opponentScore = game.final_scores?.[opponentColor] ?? 0;

        const result: 'won' | 'lost' | 'draw' =
          game.winner === 'draw' ? 'draw' : game.winner === myColor ? 'won' : 'lost';

        // Tone on tone, only because a result moved something: mint up, coral down.
        const resultClass = {
          won: 'text-mint-deep',
          lost: 'text-coral-deep',
          draw: 'text-faded',
        }[result];

        // Local games (vs the bot) have one player slot as null
        const isLocalGame = !game.player_r || !game.player_b;

        const inner = (
          <>
            <span className={`type-label w-10 ${resultClass}`}>{result}</span>
            <span className="type-num text-[15px] text-ink tabular-nums flex-1">
              {myScore} → {opponentScore}
            </span>
            {isLocalGame && <span className="type-label text-faded">vs the bot</span>}
            <span className="type-label text-faded tabular-nums">
              {game.completed_at
                ? new Date(game.completed_at).toLocaleDateString(dateLocale, { day: 'numeric', month: 'short' })
                : ''}
            </span>
          </>
        );

        return isLocalGame ? (
          <div key={game.id} className="flex items-center gap-3 py-3 border-t border-hair">
            {inner}
          </div>
        ) : (
          <Link
            key={game.id}
            href={`/play/${game.id}`}
            className="flex items-center gap-3 py-3 border-t border-hair hover:bg-wash transition-colors"
          >
            {inner}
          </Link>
        );
      })}
    </div>
  );
}
