'use client';

import { useState, useEffect } from 'react';
import { PlayerColor, GameState, PLAYER_CONFIG } from '@/lib/types';
import { useAuth } from '@/contexts/AuthContext';
import { AnalysisPanel } from './AnalysisPanel';
import { stashClaim } from '@/store/pendingClaim';
import { isRecordableLocalGame } from '@/hooks/useLocalGameRecorder';
import { withStop } from './brand/Stop';
import { Rule } from './brand/Rule';
import { PillButton } from './brand/PillButton';
import { TextLink } from './brand/TextLink';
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
  /** Show the eyebrow, headline and rule. Off on phones, where GameHead at the
   *  top of the screen already says the match is complete. */
  heading?: boolean;
  /** Why the match ended, when the score doesn't say (someone forfeited). */
  note?: string | null;
}

export function GameOverPanel({ state, onPlayAgain, ratingChange, analysis, heading = true, note = null }: GameOverPanelProps) {
  const { user, profile } = useAuth();
  const [showSignIn, setShowSignIn] = useState(false);
  // A finished 2-player local match can still be saved by a new account.
  const claimable = isRecordableLocalGame(state);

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

  const humanPlayers = state.players.filter(p => state.aiConfig[p] === undefined);
  const soloHumanColor = humanPlayers.length === 1 ? humanPlayers[0] : null;
  const youColor = state.mode === 'online' ? state.localPlayer : soloHumanColor;

  function getPlayerName(player: PlayerColor): string {
    const config = PLAYER_CONFIG[player];
    const identity = state.userIdentities[player];
    if (state.mode === 'online' && identity?.name) return identity.name;
    if (state.mode === 'local' && player === soloHumanColor && profile?.display_name) return profile.display_name;
    return config.displayName;
  }

  const totalScore = (p: PlayerColor) => (state.scores[p] ?? 0) + (state.handicaps[p] ?? 0);

  // The verdict, written as a sentence (A1). Two players get the margin
  // ("by 5 points"); the raw scores already sit in the stat band below.
  const verdict = (() => {
    if (isDraw) return 'The board is split evenly.';
    const who = winnerColor === youColor ? 'You take' : `${getPlayerName(winnerColor)} takes`;
    if (state.players.length === 2) {
      const loser = state.players.find(p => p !== winnerColor)!;
      const margin = totalScore(winnerColor) - totalScore(loser);
      if (margin > 0) return `${who} the board by ${margin} ${margin === 1 ? 'point' : 'points'}.`;
    }
    return `${who} the board.`;
  })();

  return (
    <div className="flex flex-col w-full animate-fade-in">
      {heading && (
        <>
          <p className="type-micro text-faded mb-2">
            Match complete{state.mode === 'online' ? ' · rated' : ''}
          </p>
          <h2 className="type-headline text-ink">
            {withStop(isDraw ? 'A draw' : 'Surrounded', true)}
          </h2>
          <div className="mt-3">
            <Rule />
          </div>
        </>
      )}

      <p className={`type-body text-faded tabular-nums ${heading ? 'mt-3.5' : ''}`}>{verdict}</p>
      {note && <p className="type-label text-faded mt-1">{note}</p>}

      {/* Open stat band: big numbers, micro labels, one vertical hairline */}
      <div className="flex mt-4">
        {state.players.map((player, i) => {
          const isYou = player === youColor;
          return (
            <div key={player} className={`flex-1 min-w-0 ${i > 0 ? 'border-l border-hair pl-4' : ''}`}>
              <div className={`type-num text-[28px] leading-8 ${player === winnerColor ? 'text-ink' : 'text-faded'}`}>
                {state.scores[player] ?? 0}
                {(state.handicaps[player] ?? 0) > 0 && (
                  <span className="text-lg text-faded font-normal">+{state.handicaps[player]}</span>
                )}
              </div>
              <div className="type-micro text-faded mt-1 truncate">
                {isYou ? 'you' : getPlayerName(player)}
              </div>
            </div>
          );
        })}
        {ratingChange && (
          <div className="flex-1 min-w-0 border-l border-hair pl-4">
            <div className="type-num text-[28px] leading-8 text-ink">
              {Math.round(ratingChange.after)}
            </div>
            <div className="type-micro text-faded mt-1">
              rating {ratingChange.change >= 0 ? '+' : ''}{ratingChange.change}
            </div>
          </div>
        )}
      </div>

      {/* AI analysis: one dot per move */}
      <AnalysisPanel
        analysis={analysis ?? null}
        players={state.players}
        playerNames={Object.fromEntries(state.players.map(p => [p, getPlayerName(p)])) as Record<PlayerColor, string>}
      />
      {!analysis && state.players.length > 2 && state.mode === 'local' && (
        <p className="type-label text-faded mt-3">Move analysis is available for 2-player games.</p>
      )}

      {/* Sign-in prompt for unauthenticated users */}
      {showSignIn && (
        <div className="mt-6 pt-4 border-t border-hair animate-fade-in">
          {claimable ? (
            <>
              <h3 className="type-title text-ink">Save this match?</h3>
              <p className="type-label text-faded mt-1.5">
                Create a free account now and this match goes into your record and rating, with a place on the leaderboard. Signing in to an existing account saves your matches from the next one on.
              </p>
            </>
          ) : (
            <>
              <h3 className="type-title text-ink">Keep a record?</h3>
              <p className="type-label text-faded mt-1.5">
                A free account saves your 2-player matches, with a rating and a place on the leaderboard.
              </p>
            </>
          )}
          <div className="flex flex-col items-start gap-2.5 mt-3">
            {/* Keep this match so a new account can claim it (pendingClaim). */}
            <TextLink href="/signup" arrow="forward" onClick={() => stashClaim(state)}>create a free account</TextLink>
            <TextLink href="/login" arrow="forward">sign in instead</TextLink>
          </div>
        </div>
      )}

      {/* The screen's one ink pill: the same match again. A different match
          starts from the links at the top of the column. */}
      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
        <PillButton onClick={onPlayAgain}>Play again</PillButton>

      </div>
    </div>
  );
}
