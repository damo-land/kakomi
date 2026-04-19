'use client';

import Link from 'next/link';
import type { GameRecord } from '@/lib/supabase/types';

interface GameHistoryProps {
  games: GameRecord[];
  userId: string;
}

export function GameHistory({ games, userId }: GameHistoryProps) {
  if (games.length === 0) {
    return (
      <div className="bg-zinc-900 rounded-2xl border border-zinc-700/50 p-5">
        <h3 className="text-sm font-medium text-zinc-400 mb-3">Game history</h3>
        <p className="text-sm text-zinc-500">No games played yet.</p>
      </div>
    );
  }

  return (
    <div className="bg-zinc-900 rounded-2xl border border-zinc-700/50 p-5">
      <h3 className="text-sm font-medium text-zinc-400 mb-3">Game history</h3>
      <div className="flex flex-col gap-1">
        {games.map(game => {
          const isPlayerR = game.player_r === userId;
          const myColor = isPlayerR ? 'R' : 'B';
          const myScore = game.final_scores?.[myColor] ?? 0;
          const opponentColor = isPlayerR ? 'B' : 'R';
          const opponentScore = game.final_scores?.[opponentColor] ?? 0;

          let result: 'win' | 'loss' | 'draw';
          if (game.winner === 'draw') {
            result = 'draw';
          } else if (game.winner === myColor) {
            result = 'win';
          } else {
            result = 'loss';
          }

          const resultColors = {
            win: 'text-emerald-400',
            loss: 'text-rose-400',
            draw: 'text-zinc-400',
          };

          const resultLabels = {
            win: 'W',
            loss: 'L',
            draw: 'D',
          };

          // Local games (vs AI) have one player slot as null
          const isLocalGame = !game.player_r || !game.player_b;

          const inner = (
            <>
              <span className={`text-sm font-bold w-6 text-center ${resultColors[result]}`}>
                {resultLabels[result]}
              </span>
              <span className="text-sm text-zinc-300 flex-1">
                {myScore} – {opponentScore}
              </span>
              {isLocalGame && (
                <span className="text-xs text-zinc-600">vs AI</span>
              )}
              <span className="text-xs text-zinc-500">
                {game.board_size}×{game.board_size}
              </span>
              <span className="text-xs text-zinc-600">
                {game.completed_at
                  ? new Date(game.completed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
                  : ''}
              </span>
            </>
          );

          return isLocalGame ? (
            <div
              key={game.id}
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg"
            >
              {inner}
            </div>
          ) : (
            <Link
              key={game.id}
              href={`/play/${game.id}`}
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-zinc-700/30 transition-colors group"
            >
              {inner}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
