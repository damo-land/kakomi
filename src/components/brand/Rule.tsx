/**
 * The rule (A5.2): full-width 1px ink line at 85% opacity under every screen
 * headline. Draws left to right on entry (Draw verb, handled in globals.css).
 */
export function Rule({ draw = true }: { draw?: boolean }) {
  return (
    <div
      aria-hidden
      className={draw ? 'rule-draw' : 'h-px w-full bg-ink opacity-85'}
    />
  );
}
