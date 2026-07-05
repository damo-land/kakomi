/**
 * The blue square stop (A4/A5.1). Ends headline STATEMENTS only — never
 * buttons, never body copy. Questions keep their `?`. Size is relative to the
 * surrounding font via em, so it scales with any type token.
 */
export function Stop({ settle = false }: { settle?: boolean }) {
  return (
    <span
      aria-hidden
      className={`inline-block bg-prime align-baseline ${settle ? 'animate-stop-settle' : ''}`}
      style={{ width: '0.14em', height: '0.14em', marginLeft: '0.09em' }}
    />
  );
}

/**
 * Render heading text with the stop glued to the final word (nowrap), so the
 * stop can never wrap onto a line of its own (A4). Pair with a headline that
 * does NOT use `text-balance` — balancing treats the glued unit as one token
 * and would break the line early. Non-string children fall back to a bare stop.
 */
export function withStop(children: React.ReactNode, settle = false): React.ReactNode {
  if (typeof children !== 'string') {
    return (
      <>
        {children}
        <Stop settle={settle} />
      </>
    );
  }
  const words = children.split(' ');
  const last = words.pop() ?? '';
  const lead = words.join(' ');
  return (
    <>
      {lead && `${lead} `}
      <span className="whitespace-nowrap">
        {last}
        <Stop settle={settle} />
      </span>
    </>
  );
}
