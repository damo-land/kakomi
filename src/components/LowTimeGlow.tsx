'use client';

import { PlayerColor, Phase, PLAYER_CONFIG } from '@/lib/types';

interface LowTimeGlowProps {
  turnTimeRemaining: number;
  turnTimeLimit: number;
  currentPlayer: PlayerColor;
  phase: Phase;
}

export function LowTimeGlow({ turnTimeRemaining, turnTimeLimit, currentPlayer, phase }: LowTimeGlowProps) {
  const hidden = phase === 'placing' || phase === 'finished' || turnTimeLimit === 0;
  if (hidden) return null;
  if (turnTimeRemaining > 12) return null;

  let animationClass: string;
  let spread: number;

  if (turnTimeRemaining <= 3) {
    animationClass = '';
    spread = 120;
  } else if (turnTimeRemaining <= 6) {
    animationClass = 'animate-pulse-fast';
    spread = 80;
  } else {
    animationClass = 'animate-pulse-slow';
    spread = 50;
  }

  const color = PLAYER_CONFIG[currentPlayer].rgba;

  return (
    <div
      className={`fixed inset-0 pointer-events-none z-40 ${animationClass}`}
      style={{
        boxShadow: `inset 0 0 ${spread}px ${spread / 3}px ${color} 0.35)`,
      }}
    />
  );
}
