'use client';

import { useState } from 'react';

import { Link } from '@/i18n/navigation';
import { useLocale } from 'next-intl';
import { LOCALE_META } from '@/i18n/locales';
import type { Locale } from '@/i18n/routing';
import type { GameRecord } from '@/lib/supabase/types';
import { TextButton } from '@/components/brand/TextLink';

interface GameHistoryProps {
  games: GameRecord[];
  userId: string;
}

/**
 * Why a decided game has the totals it has. `final_scores` already include
 * handicaps, so the winner normally has the higher total. Two things break
 * that: a resignation (a bot or a player can resign at any score, and the
 * scores are left as they stood) and the tiebreak on largest single territory
 * when the totals are level. Rows store no end reason, so:
 * - winner behind on totals: only a resignation does that
 * - totals level: read as the tiebreak (a resignation at level totals would be misread)
 */
function decidedBy(winnerScore: number, loserScore: number): string | null {
  if (winnerScore < loserScore) return 'by resignation';
  if (winnerScore === loserScore) return 'on tiebreak';
  return null;
}

/** How many recent games show before "show all". Short, so whatever follows
 *  the list stays in reach. */
const RECENT = 3;

/** Match record: hairline rows. Results are words; only the score is big.
 *  The last few show; the rest expand in place. */
export function GameHistory({ games, userId }: GameHistoryProps) {
  const dateLocale = LOCALE_META[useLocale() as Locale].dateLocale;
  const [showAll, setShowAll] = useState(false);
  if (games.length === 0) {
    return <p className="type-body text-faded">No games yet.</p>;
  }

  return (
    <div className="flex flex-col">
      <h3 className="type-micro text-faded pb-2">Games</h3>
      {(showAll ? games : games.slice(0, RECENT)).map(game => {
        const isPlayerR = game.player_r === userId;
        const myColor = isPlayerR ? 'R' : 'B';
        const myScore = game.final_scores?.[myColor] ?? 0;
        const opponentColor = isPlayerR ? 'B' : 'R';
        const opponentScore = game.final_scores?.[opponentColor] ?? 0;

        const result: 'won' | 'lost' | 'draw' =
          game.winner === 'draw' ? 'draw' : game.winner === myColor ? 'won' : 'lost';

        // Only two-player rows: with 3 or 4 seats, R against B says nothing about the winner.
        const twoPlayer = !game.player_g && !game.player_y && (game.player_count ?? 2) === 2;
        const note =
          !twoPlayer ? null
          : result === 'won' ? decidedBy(myScore, opponentScore)
          : result === 'lost' ? decidedBy(opponentScore, myScore)
          : null;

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
            <span className={`type-label w-10 shrink-0 ${resultClass}`}>{result}</span>
            <span className="flex-1 min-w-0 flex flex-wrap items-baseline gap-x-2">
              <span className="type-num text-base text-ink tabular-nums whitespace-nowrap">
                {myScore} → {opponentScore}
              </span>
              {note && <span className="type-label text-faded whitespace-nowrap">{note}</span>}
            </span>
            {isLocalGame && <span className="type-label text-faded whitespace-nowrap">vs the bot</span>}
            <span className="type-label text-faded tabular-nums whitespace-nowrap">
              {game.completed_at
                ? new Date(game.completed_at).toLocaleDateString(dateLocale, { day: 'numeric', month: 'short' })
                : ''}
            </span>
            {!isLocalGame && <span aria-hidden className="type-label text-prime">→</span>}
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
      {games.length > RECENT && (
        <div className="pt-3 border-t border-hair">
          {/* Expands in place, so no arrow (DESIGN.md A5.5). */}
          <TextButton onClick={() => setShowAll(v => !v)} className="text-faded hover:text-ink">
            {showAll ? 'show fewer' : `show all ${games.length} games`}
          </TextButton>
        </div>
      )}
    </div>
  );
}
