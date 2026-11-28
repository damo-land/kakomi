'use client';

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { APP_PAGES } from '@/lib/nav';
import { Sheet } from './brand/Sheet';
import { TextLink } from './brand/TextLink';

/**
 * The `···` for the app's own pages (rules, about, privacy): the fourth item
 * in the main nav. Desktop: a small dropdown anchored under the `···` (the web
 * standard). Phone: the bottom sheet (the mobile standard). Same three links,
 * same order, either way.
 *
 * `onNavigate`, when given, takes over the links (an online match asks before
 * leaving). The menu closes first; the phone sheet hands over after its close
 * animation, since two sheets never swap in the same tick (DESIGN.md A8).
 */
export function AppPagesMenu({
  className,
  active,
  dot,
  onNavigate,
  variant,
}: {
  /** Styling of the trigger, matching the nav it sits in. */
  className: string;
  /** On one of these pages: the travelling dot sits under `···`. */
  active: boolean;
  dot: React.ReactNode;
  onNavigate?: (href: string) => void;
  variant: 'dropdown' | 'sheet';
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const firstLinkRef = useRef<HTMLDivElement>(null);

  // Dropdown: close on a click outside or Escape (focus back to the trigger).
  useEffect(() => {
    if (!open || variant !== 'dropdown') return;
    const onDown = (e: globalThis.MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    // Keyboard users land on the first link.
    firstLinkRef.current?.querySelector('a')?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, variant]);

  const openPage = (href: string) => (e: MouseEvent) => {
    setOpen(false);
    if (!onNavigate) return;
    e.preventDefault();
    if (variant === 'sheet') setTimeout(() => onNavigate(href), 300);
    else onNavigate(href);
  };

  const rows = APP_PAGES.map((page, i) => (
    <div key={page.href} ref={i === 0 ? firstLinkRef : undefined} className="py-3 border-t border-hair first:border-t-0">
      <TextLink href={page.href} arrow="forward" onClick={openPage(page.href)}>{page.long}</TextLink>
    </div>
  ));

  const trigger = (
    <button
      ref={triggerRef}
      type="button"
      onClick={() => setOpen(o => !o)}
      aria-label="Rules, about and privacy"
      aria-haspopup={variant === 'sheet' ? 'dialog' : 'true'}
      aria-expanded={open}
      className={`${className} type-num text-[22px] leading-6 tracking-wider cursor-pointer`}
    >
      ···
      {active && dot}
    </button>
  );

  if (variant === 'sheet') {
    return (
      <>
        {trigger}
        <Sheet open={open} onClose={() => setOpen(false)} ariaLabel="Kakomi" title="Kakomi">
          <nav className="flex flex-col border-y border-hair mt-2 [&>div:first-child]:border-t-0">{rows}</nav>
        </Sheet>
      </>
    );
  }

  return (
    <div ref={wrapRef} className="relative">
      {trigger}
      {open && (
        <nav
          aria-label="Kakomi"
          className="absolute right-0 top-full mt-3 z-50 min-w-56 rounded-xl border border-hair bg-paper px-4 py-1 animate-fade-in"
        >
          {rows}
        </nav>
      )}
    </div>
  );
}
