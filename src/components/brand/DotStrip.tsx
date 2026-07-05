/**
 * The dot strip (A5.3): one item, one dot, at its value's height. The chart.
 * No bars, lines, axes or smoothing; a hairline baseline underneath.
 * Missed/null items are hollow faint dots on the baseline.
 */
export function DotStrip({
  values,
  min,
  max,
  height = 64,
  highlightLast = true,
  emphasis = [],
  label,
}: {
  values: (number | null)[];
  min: number;
  max: number;
  height?: number;
  /** Latest dot in Prime Blue (the "now" dot). */
  highlightLast?: boolean;
  /** Indexes drawn in coral (e.g. blunders). */
  emphasis?: number[];
  /** Every chart is labelled (A5.9). Micro caps. */
  label?: string;
}) {
  const span = Math.max(max - min, 1);
  const dot = 9;
  const travel = height - dot;

  return (
    <div>
      {label && <p className="type-micro text-faded mb-2">{label}</p>}
      <div
        className="flex items-end gap-[7px] border-b border-hair overflow-x-auto"
        style={{ height }}
        aria-hidden
      >
        {values.map((v, i) => {
          if (v === null) {
            return (
              <span
                key={i}
                className="shrink-0 rounded-full border-[1.5px] border-faint"
                style={{ width: dot - 1, height: dot - 1 }}
              />
            );
          }
          const lift = ((v - min) / span) * travel;
          const isLast = highlightLast && i === values.length - 1;
          const isEmph = emphasis.includes(i);
          return (
            <span
              key={i}
              className={`shrink-0 rounded-full animate-dot-pop ${
                isLast ? 'bg-prime' : isEmph ? 'bg-coral' : 'bg-ink'
              }`}
              style={{
                width: dot,
                height: dot,
                marginBottom: lift,
                animationDelay: `${i * 20}ms`,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
