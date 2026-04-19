'use client';

interface RatingPoint {
  rating: number;
  created_at: string;
}

interface RatingChartProps {
  history: RatingPoint[];
}

export function RatingChart({ history }: RatingChartProps) {
  if (history.length < 2) return null;

  const ratings = history.map(h => h.rating);
  const minRating = Math.min(...ratings);
  const maxRating = Math.max(...ratings);
  const range = maxRating - minRating || 100;
  const padding = range * 0.1;
  const yMin = minRating - padding;
  const yMax = maxRating + padding;

  const width = 600;
  const height = 200;
  const marginLeft = 45;
  const marginRight = 10;
  const marginTop = 10;
  const marginBottom = 25;
  const chartWidth = width - marginLeft - marginRight;
  const chartHeight = height - marginTop - marginBottom;

  const xScale = (i: number) => marginLeft + (i / (history.length - 1)) * chartWidth;
  const yScale = (r: number) => marginTop + chartHeight - ((r - yMin) / (yMax - yMin)) * chartHeight;

  // Build line path
  const linePath = history
    .map((h, i) => `${i === 0 ? 'M' : 'L'} ${xScale(i).toFixed(1)} ${yScale(h.rating).toFixed(1)}`)
    .join(' ');

  // Build gradient fill path
  const fillPath = `${linePath} L ${xScale(history.length - 1).toFixed(1)} ${(marginTop + chartHeight).toFixed(1)} L ${marginLeft} ${(marginTop + chartHeight).toFixed(1)} Z`;

  // Y-axis labels
  const yTicks = 5;
  const yLabels = Array.from({ length: yTicks }, (_, i) => {
    const value = yMin + ((yMax - yMin) * i) / (yTicks - 1);
    return Math.round(value);
  });

  // Current rating
  const current = ratings[ratings.length - 1];
  const trend = ratings.length >= 2 ? current - ratings[ratings.length - 2] : 0;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline gap-3">
        <span className="text-2xl font-bold font-mono tabular-nums text-ink-1">{Math.round(current)}</span>
        {trend !== 0 && (
          <span className={`text-sm font-medium font-mono ${trend > 0 ? 'text-sem-win' : 'text-sem-error'}`}>
            {trend > 0 ? '+' : ''}{Math.round(trend)}
          </span>
        )}
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" preserveAspectRatio="xMidYMid meet">
        {/* Grid lines */}
        {yLabels.map(v => (
          <g key={v}>
            <line
              x1={marginLeft}
              y1={yScale(v)}
              x2={width - marginRight}
              y2={yScale(v)}
              stroke="var(--ink-rule)"
              strokeWidth="0.5"
              strokeDasharray="4 4"
            />
            <text
              x={marginLeft - 8}
              y={yScale(v) + 4}
              textAnchor="end"
              fill="var(--ink-4)"
              fontSize="10"
              fontFamily="var(--font-noto-sans)"
            >
              {v}
            </text>
          </g>
        ))}

        {/* Fill gradient */}
        <defs>
          <linearGradient id="ratingFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.3" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path d={fillPath} fill="url(#ratingFill)" />

        {/* Line */}
        <path d={linePath} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" />

        {/* Current point */}
        <circle
          cx={xScale(history.length - 1)}
          cy={yScale(current)}
          r="4"
          fill="var(--accent)"
          stroke="var(--surface-void)"
          strokeWidth="2"
        />

        {/* 1000 baseline (starting rating) */}
        {yMin < 1000 && yMax > 1000 && (
          <line
            x1={marginLeft}
            y1={yScale(1000)}
            x2={width - marginRight}
            y2={yScale(1000)}
            stroke="var(--ink-3)"
            strokeWidth="0.5"
            strokeDasharray="2 3"
          />
        )}
      </svg>
    </div>
  );
}
