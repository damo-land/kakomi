/**
 * Series identity (A10): app name, lowercase, Funnel Display 600,
 * tracking -2%, blue square stop on the baseline.
 */
export function Wordmark({ size = 22 }: { size?: number }) {
  return (
    <span
      className="type-num text-ink"
      style={{ fontSize: size, letterSpacing: '-0.02em', lineHeight: 1 }}
    >
      kakomi
      <span
        aria-hidden
        className="inline-block bg-prime"
        style={{ width: '0.15em', height: '0.15em', marginLeft: '0.07em' }}
      />
    </span>
  );
}
