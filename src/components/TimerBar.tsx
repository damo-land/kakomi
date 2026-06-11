'use client';

import { PlayerColor, Phase } from '@/lib/types';

interface TimerBarProps {
  turnTimeRemaining: number;
  turnTimeLimit: number;
  currentPlayer: PlayerColor;
  phase: Phase;
  /** True in online mode when it is the opponent's turn. The timer is paused on the
   *  waiting player's client, so we render the bar muted rather than a misleading
   *  frozen full bar that implies the opponent has unlimited time. */
  dimmed?: boolean;
}

export function TimerBar({ turnTimeRemaining, turnTimeLimit, currentPlayer, phase, dimmed }: TimerBarProps) {
  const hidden = phase === 'placing' || phase === 'finished' || turnTimeLimit === 0;
  if (hidden) return null;

  if (dimmed) {
    return (
      <div className="fixed top-0 left-0 right-0 h-1.5 z-50 bg-surface-sunken">
        <div className="h-full w-full bg-ink-rule/40 animate-pulse" />
      </div>
    );
  }

  const pct = Math.max(0, (turnTimeRemaining / turnTimeLimit) * 100);

  return (
    <div className="fixed top-0 left-0 right-0 h-1.5 z-50 bg-surface-sunken">
      <div
        className={`h-full bg-accent transition-all duration-1000 ease-linear ${pct <= 10 ? 'brightness-125' : ''}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
