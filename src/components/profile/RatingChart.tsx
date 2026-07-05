'use client';

import { DotStrip } from '@/components/brand/DotStrip';

interface RatingPoint {
  rating: number;
  created_at: string;
}

interface RatingChartProps {
  history: RatingPoint[];
}

/** One rated game, one dot at its rating height; the latest dot is blue and
 *  the movement is written typographically beside it (A5.3, A5.5). */
export function RatingChart({ history }: RatingChartProps) {
  if (history.length < 2) return null;

  // Show the most recent 30 games; the strip stays readable, movement covers the rest.
  const recent = history.slice(-30);
  const ratings = recent.map(h => h.rating);
  const min = Math.min(...ratings);
  const max = Math.max(...ratings);

  const current = ratings[ratings.length - 1];
  const first = ratings[0];

  return (
    <div className="flex items-end gap-6">
      <div className="flex-1 min-w-0">
        <DotStrip
          values={ratings}
          min={min}
          max={max}
          height={72}
          label={`Rating · last ${recent.length} rated games`}
        />
      </div>
      <div className="shrink-0 pb-1">
        <div className="type-num text-[32px] leading-9 text-ink">{Math.round(current)}</div>
        {Math.round(first) !== Math.round(current) && (
          <div className="type-label text-faded tabular-nums mt-0.5">
            {Math.round(first)} → {Math.round(current)}
          </div>
        )}
      </div>
    </div>
  );
}
