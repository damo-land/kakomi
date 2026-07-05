'use client';

import type { ButtonHTMLAttributes } from 'react';
import { Link } from '@/i18n/navigation';

/**
 * The one solid ink pill (A4): at most ONE per screen. Plain label that says
 * what it does; the stop never decorates buttons. Everything else is a
 * TextLink. Press feedback: squish.
 */
function pillClass(small: boolean, className: string) {
  return `inline-flex items-center justify-center rounded-full bg-ink text-paper
    font-display font-semibold cursor-pointer select-none
    transition-transform duration-[120ms] active:scale-[0.97]
    disabled:opacity-40 disabled:cursor-default
    ${small ? 'h-11 px-6 text-base' : 'h-[54px] px-7 text-lg'} ${className}`;
}

export function PillButton({
  children,
  small = false,
  className = '',
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { small?: boolean }) {
  return (
    <button {...rest} type={type} className={pillClass(small, className)}>
      {children}
    </button>
  );
}

/**
 * A pill that navigates. Use this instead of wrapping a PillButton in a Link:
 * a <button> inside an <a> is invalid interactive nesting (double tab stop,
 * Enter does nothing). Renders a single locale-aware <Link> styled as the pill.
 */
export function PillLink({
  children,
  href,
  small = false,
  className = '',
}: {
  children: React.ReactNode;
  href: string;
  small?: boolean;
  className?: string;
}) {
  return (
    <Link href={href} className={pillClass(small, className)}>
      {children}
    </Link>
  );
}
