'use client';

import { useEffect, useRef } from 'react';

/**
 * One overlay language (A8): EVERY overlay is this sheet. Paper surface, top
 * radius 28, faint 40x5 handle, dim backdrop, springs up, backdrop-tap
 * dismisses. Built on native <dialog> for focus trapping and Escape.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  ariaLabel,
  dismissable = true,
}: {
  open: boolean;
  onClose: () => void;
  /** Sheet title (title token). Statements get their stop by the caller. */
  title?: React.ReactNode;
  children: React.ReactNode;
  ariaLabel?: string;
  /** False for a sheet that closes itself (a countdown): Escape and backdrop
   *  taps are ignored. */
  dismissable?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // showModal() focuses the first link or button, and browsers (iOS
      // WebKit included) can draw its focus ring after a tap, so the sheet
      // opens looking like something is selected. Focus the unstyled content
      // instead; Tab still goes straight to the first control.
      contentRef.current?.focus({ preventScroll: true });
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={ariaLabel}
      onClose={onClose}
      onCancel={(e) => {
        if (!dismissable) e.preventDefault();
      }}
      onClick={(e) => {
        // Backdrop tap dismisses: clicks on the dialog element itself (not
        // its children) land on the backdrop area.
        if (dismissable && e.target === ref.current) onClose();
      }}
    >
      <div ref={contentRef} tabIndex={-1} className="px-6 pb-7 pt-3 outline-none">
        <div aria-hidden className="mx-auto mb-4 h-[5px] w-10 rounded-full bg-faint sm:hidden" />
        {title && <div className="type-title text-ink mb-2">{title}</div>}
        {children}
      </div>
    </dialog>
  );
}
