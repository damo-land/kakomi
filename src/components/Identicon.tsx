'use client';

import { generateIdenticon } from '@/utils/identicon';

interface IdenticonProps {
  seed: number;
  color: string; // CSS colour, e.g. PLAYER_CONFIG[p].cssVar
  size?: number;
}

/** Player identicon drawn on the dot grid: circles, not pixels (A4). */
export function Identicon({ seed, color, size = 20 }: IdenticonProps) {
  const grid = generateIdenticon(seed);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 7 7"
      style={{ display: 'inline-block', verticalAlign: 'middle' }}
    >
      {grid.map((row, y) =>
        row.map((filled, x) =>
          filled ? (
            <circle
              key={`${x}-${y}`}
              cx={x + 0.5}
              cy={y + 0.5}
              r={0.42}
              fill={color}
              opacity={0.9}
            />
          ) : null
        )
      )}
    </svg>
  );
}
