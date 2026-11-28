'use client';

import { useRouter } from '@/i18n/navigation';
import { canGoBack } from '@/lib/navHistory';
import { TextButton } from './TextLink';

/**
 * `← back` at the top of a pushed screen. Goes back in history when there is
 * an in-app entry behind this one. At the first entry (cold start, deep link,
 * reload of a shared URL) `history.back()` would do nothing in the native
 * shell, so it replaces the current entry with `fallback` instead.
 */
export function BackLink({ fallback, className }: { fallback: string; className?: string }) {
  const router = useRouter();
  // canGoBack() reads module state that changes on every navigation, so it is
  // checked at click time, never during render.
  const onClick = () => {
    if (canGoBack()) router.back();
    else router.replace(fallback);
  };
  return (
    <TextButton onClick={onClick} arrow="back" className={className}>
      back
    </TextButton>
  );
}
