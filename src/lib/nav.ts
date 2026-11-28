export type NavTab = 'play' | 'ranks' | 'you' | 'more';

/** The app's own pages: secondary links in the desktop header, and the `···`
 *  sheet in the phone tab bar. Same list, same order, everywhere. */
export const APP_PAGES = [
  { href: '/rules', label: 'rules', long: 'how wall go works' },
  { href: '/about', label: 'about', long: 'about kakomi' },
  { href: '/privacy', label: 'privacy', long: 'privacy' },
] as const;

/**
 * Which bottom/header tab a path belongs to. Pathnames come from
 * `usePathname()` in `@/i18n/navigation`, so they carry no locale prefix.
 *
 * - `/` and `/play*` are play
 * - `/leaderboard` and other players' profiles (`/profile/<x>`) are ranks
 * - exactly `/profile`, `/login`, `/signup`, `/onboarding` are you
 * - rules, about, privacy are `more` (the phone's `···`)
 * - anything else lights no tab
 */
export function activeTab(pathname: string): NavTab | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (path === '/' || path === '/play' || path.startsWith('/play/')) return 'play';
  if (path === '/leaderboard' || path.startsWith('/profile/')) return 'ranks';
  if (path === '/profile' || path === '/login' || path === '/signup' || path === '/onboarding') return 'you';
  if (APP_PAGES.some(p => p.href === path)) return 'more';
  return null;
}
