'use client';

import { PlayerColor, PLAYER_CONFIG } from '@/lib/types';

interface ScoreChartProps {
  scoreHistory: Array<Partial<Record<PlayerColor, number>>>;
  players: PlayerColor[];
}

export function ScoreChart({ scoreHistory, players }: ScoreChartProps) {
  if (scoreHistory.length < 2) {
    return null;
  }

  const width = 280;
  const height = 120;
  const padX = 4;
  const padY = 8;

  const maxScore = Math.max(
    1,
    ...scoreHistory.flatMap(s => players.map(p => s[p] ?? 0))
  );
  const turns = scoreHistory.length - 1;

  const xScale = (t: number) => padX + (t / turns) * (width - 2 * padX);
  const yScale = (v: number) => height - padY - (v / maxScore) * (height - 2 * padY);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full max-w-[280px]">
      {/* Grid lines */}
      {[0.25, 0.5, 0.75].map(frac => (
        <line
          key={frac}
          x1={padX}
          y1={yScale(maxScore * frac)}
          x2={width - padX}
          y2={yScale(maxScore * frac)}
          stroke="rgba(255,255,255,0.06)"
          strokeWidth={0.5}
        />
      ))}

      {players.map(player => {
        const config = PLAYER_CONFIG[player];
        const color = `${config.rgba} 1)`;
        const fillColor = `${config.rgba} 0.15)`;

        const points = scoreHistory.map((s, i) => {
          const v = s[player] ?? 0;
          return `${xScale(i)},${yScale(v)}`;
        });

        const polylineStr = points.join(' ');

        // Area polygon: line points + bottom-right + bottom-left
        const areaStr = `${points.join(' ')} ${xScale(turns)},${yScale(0)} ${xScale(0)},${yScale(0)}`;

        return (
          <g key={player}>
            <polygon points={areaStr} fill={fillColor} />
            <polyline
              points={polylineStr}
              fill="none"
              stroke={color}
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        );
      })}
    </svg>
  );
}
