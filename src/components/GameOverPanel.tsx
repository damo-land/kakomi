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
    return config.displayName;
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
              name: PLAYER_CONFIG[p].displayName,
              score: state.scores[p] ?? 0,
            })),
            winner: isDraw ? 'draw' : PLAYER_CONFIG[winnerColor].displayName,
            scoreHistory: state.scoreHistory.map(s =>
              Object.fromEntries(state.players.map(p => [
                PLAYER_CONFIG[p].displayName,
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
    <div className="flex flex-col gap-4 p-5 bg-surface-raised rounded-2xl border border-ink-rule w-full animate-fade-in">
      {/* Winner — ceremonial */}
      <div className="text-center py-6 relative overflow-hidden">
        <span aria-hidden className="absolute inset-0 flex items-center justify-center text-[180px] font-serif text-surface-raised leading-none pointer-events-none select-none">囲</span>
        <div className="relative">
          <div className="font-mono text-[11px] tracking-[0.14em] uppercase text-accent-dim mb-2">Match complete</div>
          {!isDraw && winnerIdentity && winnerConfig && (
            <div className="flex justify-center mb-3">
              <Identicon seed={winnerIdentity.seed} color={winnerConfig.rgba} size={32} />
            </div>
          )}
          <h2 className="font-serif font-medium text-2xl tracking-tight text-ink-1">
            {isDraw ? 'A draw.' : `${getPlayerName(winnerColor)} surrounds the board.`}
          </h2>
        </div>
      </div>

      {/* Final scores */}
      <div className="flex flex-col gap-1.5">
        {state.players.map(player => {
            const config = PLAYER_CONFIG[player];
            const identity = state.userIdentities[player];
            const score = state.scores[player] ?? 0;
            const isWinner = player === winnerColor;
            return (
              <div key={player} className={`flex items-center gap-2 px-3 py-1.5 rounded-lg ${isWinner ? 'bg-surface-base' : ''}`}>
                {identity && (
                  <Identicon seed={identity.seed} color={config.rgba} size={18} />
                )}
                <span className={`text-sm flex-1 ${isWinner ? 'text-ink-1 font-semibold' : 'text-ink-3'}`}>
                  {getPlayerName(player)}
                </span>
                <span className={`font-mono font-bold text-sm tabular-nums ${config.text}`}>
                  {(state.handicaps[player] ?? 0) > 0 ? (
                    <>
                      {score - state.handicaps[player]!}
                      <span className="text-ink-4 text-xs">+{state.handicaps[player]}</span>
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
        <span className="font-mono text-[11px] tracking-[0.14em] uppercase text-ink-3">Game analysis</span>
        {analysisLoading && (
          <span className="text-xs text-ink-4 italic animate-pulse">Analyzing game...</span>
        )}
        {analysis && (
          <div className="max-h-32 overflow-y-auto scrollbar-subtle">
            <p className="text-xs text-ink-2 italic leading-relaxed">{analysis}</p>
          </div>
        )}
        {analysisError && (
          <span className="text-xs text-ink-4 italic">Analysis unavailable — start Ollama to enable</span>
        )}
      </div>

      {/* Play again */}
      <button
        onClick={onPlayAgain}
        className="mt-1 px-5 py-2.5 rounded-xl text-sm font-bold bg-accent text-surface-void hover:brightness-110 shadow-lg shadow-accent/20 transition-all cursor-pointer active:scale-95"
      >
        Play again
      </button>
    </div>
  );
}
