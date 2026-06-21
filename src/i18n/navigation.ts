import { createNavigation } from 'next-intl/navigation';
import { routing } from './routing';

/**
 * Locale-aware navigation APIs. Internal navigation MUST use these instead of
 * `next/link` / `next/navigation` so the active locale prefix is preserved
 * (a plain `<Link href="/play">` silently drops the `/pl|/ja|/ko` prefix).
 */
export const { Link, redirect, usePathname, useRouter, getPathname } =
  createNavigation(routing);
