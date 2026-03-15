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

  const config = PLAYER_CONFIG[currentPlayer];
  const colorClass = pct <= 10 ? config.bg.replace('-400', '-300') : config.bg;

  return (
    <div className="fixed top-0 left-0 right-0 h-1.5 z-50 bg-zinc-900/80">
      <div
        className={`h-full ${colorClass} transition-all duration-1000 ease-linear`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
