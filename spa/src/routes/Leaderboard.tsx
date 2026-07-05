// Identical to the web leaderboard; reuse the shared client component
// (supabase client + next-intl locale resolve through the spa aliases).
export { LeaderboardClient as Leaderboard } from '@/app/[locale]/leaderboard/LeaderboardClient';
