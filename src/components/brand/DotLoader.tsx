/**
 * Loading (A6): the score-fill loader — five dots filling and emptying in
 * sequence. Never a system spinner. Reduce Motion gets a static line.
 */
export function DotLoader({ label = 'Loading' }: { label?: string }) {
  return (
    <span role="status" aria-label={label} className="inline-flex items-center gap-[7px]">
      {[0, 1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className="dot-loader-dot h-[9px] w-[9px] rounded-full bg-faint"
          style={{ animationDelay: `${i * 120}ms` }}
        />
      ))}
    </span>
  );
}
