'use client';

import { useState, useEffect } from 'react';
import { PlayerColor, GameState, PLAYER_CONFIG } from '@/lib/types';
import { useAuth } from '@/contexts/AuthContext';
import { Identicon } from './Identicon';
import { ScoreChart } from './ScoreChart';

interface GameOverPanelProps {
  state: GameState;
  onPlayAgain: () => void;
}

export function GameOverPanel({ state, onPlayAgain }: GameOverPanelProps) {
  const { profile } = useAuth();
  const [analysis, setAnalysis] = useState<string | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(true);
  const [analysisError, setAnalysisError] = useState(false);

  const isDraw = state.winner === 'draw';
  const winnerColor = state.winner as PlayerColor;
  const winnerConfig = !isDraw ? PLAYER_CONFIG[winnerColor] : null;
  const winnerIdentity = !isDraw ? state.userIdentities[winnerColor] : null;

  // Determine which player is the signed-in human (only when exactly 1 human)
  const humanPlayers = state.players.filter(p => state.aiConfig[p] === undefined);
  const soloHumanColor = humanPlayers.length === 1 ? humanPlayers[0] : null;

  function getPlayerName(player: PlayerColor): string {
    const config = PLAYER_CONFIG[player];
    const identity = state.userIdentities[player];
    if (state.mode === 'online' && identity?.name) return identity.name;
    if (state.mode === 'local' && player === soloHumanColor && profile?.display_name) return profile.display_name;
    return config.name;
  }

  useEffect(() => {
    let cancelled = false;

    async function fetchAnalysis() {
      try {
        const res = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            boardSize: state.boardSize,
            playerCount: state.players.length,
            players: state.players.map(p => ({
              color: p,
              name: PLAYER_CONFIG[p].name,
              score: state.scores[p] ?? 0,
            })),
            winner: isDraw ? 'draw' : PLAYER_CONFIG[winnerColor].name,
            scoreHistory: state.scoreHistory.map(s =>
              Object.fromEntries(state.players.map(p => [
                PLAYER_CONFIG[p].name,
                s[p] ?? 0,
              ]))
            ),
          }),
        });

        if (!res.ok) throw new Error('Failed');
        const data = await res.json();
        if (!cancelled) {
          setAnalysis(data.analysis);
          setAnalysisLoading(false);
        }
      } catch {
        if (!cancelled) {
          setAnalysisError(true);
          setAnalysisLoading(false);
        }
      }
    }

    fetchAnalysis();
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex flex-col gap-4 p-5 bg-zinc-900 rounded-2xl border border-zinc-700/50 w-full animate-fade-in">
      {/* Winner */}
      <div className="flex items-center gap-3 mb-6">
        {!isDraw && winnerConfig && winnerIdentity && (
          <Identicon seed={winnerIdentity.seed} color={winnerConfig.rgba} size={32} />
        )}
        <span className="text-xl font-extrabold text-zinc-100">
          {isDraw ? 'Draw!' : `${getPlayerName(winnerColor)} wins!`}
        </span>
      </div>

      {/* Final scores */}
      <div className="flex flex-col gap-1.5">
        {state.players.map(player => {
            const config = PLAYER_CONFIG[player];
            const identity = state.userIdentities[player];
            const score = state.scores[player] ?? 0;
            const isWinner = player === winnerColor;
            return (
              <div key={player} className={`flex items-center gap-2 px-3 py-1.5 rounded-lg ${isWinner ? 'bg-zinc-800' : ''}`}>
                {identity && (
                  <Identicon seed={identity.seed} color={config.rgba} size={18} />
                )}
                <span className={`text-sm flex-1 ${isWinner ? 'text-zinc-100 font-semibold' : 'text-zinc-400'}`}>
                  {getPlayerName(player)}
                </span>
                <span className={`font-mono font-bold text-sm ${config.text}`}>
                  {(state.handicaps[player] ?? 0) > 0 ? (
                    <>
                      {score - state.handicaps[player]!}
                      <span className="text-zinc-500 text-xs">+{state.handicaps[player]}</span>
                    </>
                  ) : (
                    score
                  )}
                </span>
              </div>
            );
          })}
      </div>

      {/* Advantage chart */}
      <ScoreChart scoreHistory={state.scoreHistory} players={state.players} />

      {/* LLM Analysis — scrollable */}
      <div className="flex flex-col gap-1">
        <span className="text-xs font-medium text-zinc-500">Game analysis</span>
        {analysisLoading && (
          <span className="text-xs text-zinc-500 italic animate-pulse">Analyzing game...</span>
        )}
        {analysis && (
          <div className="max-h-32 overflow-y-auto scrollbar-subtle">
            <p className="text-xs text-zinc-400 italic leading-relaxed">{analysis}</p>
          </div>
        )}
        {analysisError && (
          <span className="text-xs text-zinc-600 italic">Analysis unavailable — start Ollama to enable</span>
        )}
      </div>

      {/* Play again */}
      <button
        onClick={onPlayAgain}
        className="mt-1 px-5 py-2.5 rounded-xl text-sm font-bold bg-indigo-500 text-white hover:bg-indigo-400 shadow-lg shadow-indigo-500/20 transition-all cursor-pointer active:scale-95"
      >
        Play again
      </button>
    </div>
  );
}
