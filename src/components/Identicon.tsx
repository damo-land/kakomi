'use client';

import { generateIdenticon } from '@/utils/identicon';

interface IdenticonProps {
  seed: number;
  color: string; // rgba string from PLAYER_CONFIG e.g. "rgba(244, 63, 94,"
  size?: number;
}

export function Identicon({ seed, color, size = 20 }: IdenticonProps) {
  const grid = generateIdenticon(seed);
  const fillColor = `${color} 0.9)`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 7 7"
      className="rounded-sm"
      style={{ display: 'inline-block', verticalAlign: 'middle' }}
    >
      {grid.map((row, y) =>
        row.map((filled, x) =>
          filled ? (
            <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={fillColor} />
          ) : null
        )
      )}
    </svg>
  );
}
