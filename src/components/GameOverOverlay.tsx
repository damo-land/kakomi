'use client';

import { PlayerColor, GameState, PLAYER_CONFIG } from '@/lib/types';

interface GameOverOverlayProps {
  state: GameState;
  onPlayAgain: () => void;
}

export function GameOverOverlay({ state, onPlayAgain }: GameOverOverlayProps) {
  if (state.phase !== 'finished') return null;

  const isDraw = state.winner === 'draw';
  const winnerColor = state.winner as PlayerColor;

  const winnerConfig = !isDraw ? PLAYER_CONFIG[winnerColor] : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 animate-fade-in">
      <div className="animate-dialog-in bg-zinc-900 rounded-2xl shadow-2xl border border-zinc-700 p-8 flex flex-col items-center gap-5 max-w-xs w-full mx-4">
        {isDraw ? (
          <div className="text-3xl font-extrabold text-zinc-200">Draw!</div>
        ) : (
          <>
            <div className={`w-16 h-16 rounded-full ${winnerConfig!.bg} ${winnerConfig!.shadow} shadow-lg`} />
            <div className="text-2xl font-extrabold text-zinc-100">
              {winnerConfig!.name} Wins!
            </div>
          </>
        )}

        <div className="flex gap-6 text-center">
          {state.players.map((player, i) => {
            const config = PLAYER_CONFIG[player];
            return (
              <div key={player} className="flex flex-col items-center">
                {i > 0 && (
                  <div className="text-zinc-600 text-2xl font-light self-end mb-0.5 -ml-4 mr-2 hidden" />
                )}
                <span className={`w-6 h-6 rounded-full ${config.bg} inline-block mb-1`} />
                <span className="text-2xl font-bold font-mono text-zinc-100">
                  {state.handicap && state.handicap.player === player ? (
                    <>
                      {(state.scores[player] ?? 0) - state.handicap.points}
                      <span className="text-zinc-500 text-lg">+{state.handicap.points}</span>
                    </>
                  ) : (
                    state.scores[player] ?? 0
                  )}
                </span>
              </div>
            );
          })}
        </div>

        <button
          onClick={onPlayAgain}
          className="mt-2 px-6 py-2.5 rounded-xl text-sm font-bold bg-indigo-500 text-white hover:bg-indigo-400 shadow-lg shadow-indigo-500/20 transition-all cursor-pointer active:scale-95"
        >
          Play again
        </button>
      </div>
    </div>
  );
}
