import { withStop } from './Stop';
import { Rule } from './Rule';

/**
 * Every screen opens the same way (A5.8): micro caps eyebrow, a headline
 * sentence that already contains the answer, the rule. Statements end with
 * the blue stop; questions keep their `?` (pass punctuation="none" and put
 * the `?` in the text).
 */
export function ScreenHead({
  eyebrow,
  children,
  punctuation = 'stop',
  size = 'display',
}: {
  eyebrow?: string;
  children: React.ReactNode;
  punctuation?: 'stop' | 'none';
  size?: 'display' | 'headline';
}) {
  return (
    <header>
      {eyebrow && <p className="type-micro text-faded mb-2.5">{eyebrow}</p>}
      <h1 className={`${size === 'display' ? 'type-display' : 'type-headline'} text-ink`}>
        {punctuation === 'stop' ? withStop(children) : children}
      </h1>
      <div className="mt-3.5">
        <Rule />
      </div>
    </header>
  );
}
