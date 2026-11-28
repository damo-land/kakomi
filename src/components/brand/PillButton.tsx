'use client';

import type { ButtonHTMLAttributes } from 'react';
import { Link } from '@/i18n/navigation';

/**
 * The one solid ink pill (A4): at most ONE per screen. Plain label that says
 * what it does; the stop never decorates buttons. Everything else is a
 * TextLink. Press feedback: squish.
 */
/** One size everywhere (DESIGN.md A4): 54 tall, Funnel Display 600 at 18. */
function pillClass(className: string) {
  return `inline-flex items-center justify-center rounded-full bg-ink text-paper
    font-display font-semibold cursor-pointer select-none
    transition-transform duration-[120ms] active:scale-[0.97]
    disabled:opacity-40 disabled:cursor-default
    h-[54px] px-7 text-lg ${className}`;
}

export function PillButton({
  children,
  className = '',
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> ) {
  return (
    <button {...rest} type={type} className={pillClass(className)}>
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
  className = '',
}: {
  children: React.ReactNode;
  href: string;
  className?: string;
}) {
  return (
    <Link href={href} className={pillClass(className)}>
      {children}
    </Link>
  );
}
