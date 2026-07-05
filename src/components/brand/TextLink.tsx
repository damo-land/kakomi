'use client';

import { Link } from '@/i18n/navigation';
import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from 'react';

/**
 * Editorial action (A5.6): every non-pill action is an underlined lowercase
 * text link. Optional arrow: `→` for forward actions (blue, it acts),
 * `←` for back (ink). On hover the gap opens ~5px (arrow nudge).
 */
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
        <span className="inline-block transition-transform duration-[250ms] group-hover:-translate-x-[5px]">
          ←{' '}
        </span>
      )}
      {children}
      {arrow === 'forward' && (
        <span className="inline-block text-prime transition-transform duration-[250ms] group-hover:translate-x-[5px]">
          {' '}→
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
      className={`group text-link text-ink cursor-pointer ${className}`}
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
      className={`group text-link text-ink cursor-pointer ${className}`}
    >
      <ArrowLabel arrow={arrow}>{children}</ArrowLabel>
    </button>
  );
}
