'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { PlayerColor, GameState, PLAYER_CONFIG } from '@/lib/types';
import { useAuth } from '@/contexts/AuthContext';
import { Identicon } from './Identicon';
import { AnalysisPanel } from './AnalysisPanel';
import type { GameAnalysis } from '@/hooks/useGameAnalysis';
import type { RatingChange } from '@/hooks/useLocalGameRecorder';

const DISMISS_KEY = 'signin-prompt-dismissed';
const DISMISS_COOLDOWN_GAMES = 3;

function shouldShowSignInPrompt(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return true;
    const dismissed = JSON.parse(raw);
    return (dismissed.gamesPlayed ?? 0) >= DISMISS_COOLDOWN_GAMES;
  } catch {
    return true;
  }
}

function dismissSignInPrompt() {
  localStorage.setItem(DISMISS_KEY, JSON.stringify({ gamesPlayed: 0 }));
}

function incrementDismissCounter() {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return;
    const dismissed = JSON.parse(raw);
    dismissed.gamesPlayed = (dismissed.gamesPlayed ?? 0) + 1;
    localStorage.setItem(DISMISS_KEY, JSON.stringify(dismissed));
  } catch {
    // ignore
  }
}

interface GameOverPanelProps {
  state: GameState;
  onPlayAgain: () => void;
  ratingChange?: RatingChange | null;
  analysis?: GameAnalysis | null;
}

export function GameOverPanel({ state, onPlayAgain, ratingChange, analysis }: GameOverPanelProps) {
  const { user, profile } = useAuth();
  const [showSignIn, setShowSignIn] = useState(false);

  useEffect(() => {
    if (!user && state.phase === 'finished') {
      if (shouldShowSignInPrompt()) {
        queueMicrotask(() => setShowSignIn(true));
      } else {
        incrementDismissCounter();
      }
    }
  }, [user, state.phase]);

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
                      {score}
                      <span className="text-ink-4 text-xs ml-0.5">+{state.handicaps[player]}</span>
                    </>
                  ) : (
                    score
                  )}
                </span>
              </div>
            );
          })}
      </div>

      {/* AI analysis */}
      <AnalysisPanel
        analysis={analysis ?? null}
        players={state.players}
        playerNames={Object.fromEntries(state.players.map(p => [p, getPlayerName(p)])) as Record<PlayerColor, string>}
      />
      {!analysis && state.players.length > 2 && state.mode === 'local' && (
        <p className="text-[11px] text-ink-4 text-center">Move analysis is available for 2-player games.</p>
      )}

      {/* Rating change indicator */}
      {ratingChange && (
        <div className="flex items-center justify-center gap-2 py-2 animate-fade-in">
          <span className="font-mono text-[11px] tracking-[0.14em] uppercase text-ink-3">Rating</span>
          <span className="font-mono text-sm font-bold tabular-nums text-ink-2">
            {Math.round(ratingChange.after)}
          </span>
          <span className={`font-mono text-sm font-bold tabular-nums ${ratingChange.change >= 0 ? 'text-sem-win' : 'text-sem-error'}`}>
            {ratingChange.change >= 0 ? '+' : ''}{ratingChange.change}
          </span>
        </div>
      )}

      {/* Sign-in prompt for unauthenticated users */}
      {showSignIn && (
        <div className="flex flex-col gap-3 p-4 rounded-xl bg-surface-base border border-ink-rule animate-fade-in">
          <div className="text-center">
            <h3 className="text-[15px] leading-[23px] font-semibold text-ink-1">Save your match?</h3>
            <p className="text-[13px] leading-[20px] text-ink-2 mt-1">
              Create a free account to track your rating, save match history, and climb the leaderboard.
            </p>
          </div>
          <div className="flex gap-2">
            <Link
              href="/signup"
              className="flex-1 text-center px-4 py-2 rounded-lg text-[13px] leading-[20px] font-bold bg-accent text-surface-void hover:brightness-110 transition-all"
            >
              Sign up
            </Link>
            <button
              onClick={() => { setShowSignIn(false); dismissSignInPrompt(); }}
              className="flex-1 px-4 py-2 rounded-lg text-[13px] leading-[20px] font-medium text-ink-3 bg-surface-raised border border-ink-rule hover:text-ink-1 transition-colors cursor-pointer"
            >
              Skip
            </button>
          </div>
          <Link href="/login" className="text-center text-[13px] leading-[20px] text-ink-3 hover:text-ink-2 transition-colors">
            Already have an account? Sign in
          </Link>
        </div>
      )}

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
