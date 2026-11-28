'use client';

import { Link } from '@/i18n/navigation';
import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from 'react';

/**
 * Editorial action (A5.6): every non-pill action is an underlined lowercase
 * text link. Arrows (DESIGN.md A5.5): `→` when the link takes you somewhere
 * (another screen, another site, a setup sheet), blue; `←` only for going
 * back, ink; none when it acts where you are. The arrow sits a thin gap
 * from the word and the gap opens ~5px on hover.
 *
 * The hit area is padded to ~44px tall (py + matching negative margin), so
 * links are easy to tap without changing the layout.
 */
const HIT = 'py-2.5 -my-2.5';
function ArrowLabel({
  children,
  arrow,
}: {
  children: React.ReactNode;
  arrow?: 'forward' | 'back';
}) {
  return (
    <>
      {arrow === 'back' && (
        <span aria-hidden className="inline-block mr-[0.3em] transition-transform duration-[250ms] group-hover:-translate-x-[5px]">
          ←
        </span>
      )}
      {children}
      {arrow === 'forward' && (
        <span aria-hidden className="inline-block ml-[0.3em] text-prime transition-transform duration-[250ms] group-hover:translate-x-[5px]">
          →
        </span>
      )}
    </>
  );
}

export function TextLink({
  href,
  children,
  arrow,
  className = '',
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  arrow?: 'forward' | 'back';
}) {
  return (
    <Link
      href={href}
      {...rest}
      className={`group text-link text-ink cursor-pointer ${HIT} ${className}`}
    >
      <ArrowLabel arrow={arrow}>{children}</ArrowLabel>
    </Link>
  );
}

export function TextButton({
  children,
  arrow,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { arrow?: 'forward' | 'back' }) {
  return (
    <button
      {...rest}
      className={`group text-link text-ink cursor-pointer ${HIT} ${className}`}
    >
      <ArrowLabel arrow={arrow}>{children}</ArrowLabel>
    </button>
  );
}

/** A link to another site: opens in a new tab and always carries → (A4:
 *  "externals use →"), also inside a sentence. */
export function ExternalLink({ href, children, className = '' }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={`group text-link text-ink ${HIT} ${className}`}>
      <ArrowLabel arrow="forward">{children}</ArrowLabel>
    </a>
  );
}
