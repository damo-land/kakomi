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

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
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
      <div className="px-6 pb-7 pt-3">
        <div aria-hidden className="mx-auto mb-4 h-[5px] w-10 rounded-full bg-faint sm:hidden" />
        {title && <div className="type-title text-ink mb-2">{title}</div>}
        {children}
      </div>
    </dialog>
  );
}
