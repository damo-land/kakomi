'use client';

import { PlayerColor, Phase, PLAYER_CONFIG } from '@/lib/types';

interface TimerBarProps {
  turnTimeRemaining: number;
  turnTimeLimit: number;
  currentPlayer: PlayerColor;
  phase: Phase;
}

export function TimerBar({ turnTimeRemaining, turnTimeLimit, currentPlayer, phase }: TimerBarProps) {
  const hidden = phase === 'placing' || phase === 'finished' || turnTimeLimit === 0;
  if (hidden) return null;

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
