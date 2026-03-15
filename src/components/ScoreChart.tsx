'use client';

import { PlayerColor, PLAYER_CONFIG } from '@/lib/types';

interface ScoreChartProps {
  influenceHistory: Array<Partial<Record<PlayerColor, number>>>;
  players: PlayerColor[];
}

export function ScoreChart({ influenceHistory, players }: ScoreChartProps) {
  if (influenceHistory.length < 2 || players.length < 2) {
    return null;
  }

  const width = 320;
  const height = 140;
  const padX = 8;
  const padY = 4;
  const chartH = height - 2 * padY;
  const turns = influenceHistory.length - 1;

  const xScale = (t: number) => padX + (t / turns) * (width - 2 * padX);

  // Compute percentage shares per turn
  // Each turn: total = sum of all player scores, share = score / total
  const shares = influenceHistory.map(s => {
    const total = players.reduce((sum, p) => sum + (s[p] ?? 0), 0);
    if (total === 0) {
      // Even split when no territory claimed yet
      return players.map(() => 1 / players.length);
    }
    return players.map(p => (s[p] ?? 0) / total);
  });

  // Build stacked area paths — players rendered top to bottom in order
  // cumulative[turn][playerIndex] = sum of shares for players 0..playerIndex
  const cumulative = shares.map(turnShares => {
    const cum: number[] = [];
    let running = 0;
    for (const s of turnShares) {
      running += s;
      cum.push(running);
    }
    return cum;
  });

  // yScale: 0% at top, 100% at bottom
  const yScale = (frac: number) => padY + frac * chartH;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full">
      {/* 50% line */}
      <line
        x1={padX} y1={yScale(0.5)} x2={width - padX} y2={yScale(0.5)}
        stroke="rgba(255,255,255,0.1)"
        strokeWidth={0.5}
        strokeDasharray="4,4"
      />

      {/* Stacked areas — rendered bottom-up so first player is on top */}
      {players.map((player, pi) => {
        const config = PLAYER_CONFIG[player];
        const fillColor = `${config.rgba} 0.35)`;

        // Top edge: cumulative up to previous player (or 0 for first)
        // Bottom edge: cumulative up to this player
        const topY = (t: number) => pi === 0 ? 0 : cumulative[t][pi - 1];
        const botY = (t: number) => cumulative[t][pi];

        // Build polygon: top edge left-to-right, then bottom edge right-to-left
        const topPoints = Array.from({ length: turns + 1 }, (_, t) =>
          `${xScale(t)},${yScale(topY(t))}`
        ).join(' ');
        const botPoints = Array.from({ length: turns + 1 }, (_, t) =>
          `${xScale(turns - t)},${yScale(botY(turns - t))}`
        ).join(' ');

        return (
          <polygon
            key={player}
            points={`${topPoints} ${botPoints}`}
            fill={fillColor}
          />
        );
      })}

      {/* Boundary lines between bands */}
      {players.slice(0, -1).map((_, pi) => {
        const linePoints = Array.from({ length: turns + 1 }, (_, t) =>
          `${xScale(t)},${yScale(cumulative[t][pi])}`
        ).join(' ');

        return (
          <polyline
            key={pi}
            points={linePoints}
            fill="none"
            stroke="rgba(255,255,255,0.15)"
            strokeWidth={1}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      })}

      {/* Player labels — positioned in the middle of their final band */}
      {players.map((player, pi) => {
        const config = PLAYER_CONFIG[player];
        const lastTop = pi === 0 ? 0 : cumulative[turns][pi - 1];
        const lastBot = cumulative[turns][pi];
        const midFrac = (lastTop + lastBot) / 2;
        const bandSize = lastBot - lastTop;

        // Only show label if the band is big enough
        if (bandSize < 0.08) return null;

        return (
          <text
            key={player}
            x={width - padX - 2}
            y={yScale(midFrac)}
            fontSize={11}
            fontWeight={500}
            fill={`${config.rgba} 0.8)`}
            textAnchor="end"
            dominantBaseline="central"
          >
            {config.name}
          </text>
        );
      })}
    </svg>
  );
}
