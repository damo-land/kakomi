'use client';

import type { ReactNode } from 'react';
import type { Profile } from '@/lib/supabase/types';
import { ProfileHeader } from './ProfileHeader';
import { StatsCard } from './StatsCard';
import { RatingChart } from './RatingChart';
import { GameHistory } from './GameHistory';
import type { ProfileData } from './useProfileData';

/** Ratings, the chart and the games list are all for this board size. */
const BOARD_SIZE = 7;

/**
 * One layout for your own profile and another player's (D6): header block,
 * stats, rating chart, games (the last few, expandable). `children` go at
 * the bottom.
 */
export function ProfileView({
  profile,
  eyebrow,
  data,
  className = '',
  action,
  children,
}: {
  profile: Profile;
  eyebrow: string;
  data: ProfileData;
  className?: string;
  /** Top right of the header (your own profile's `···`). */
  action?: ReactNode;
  children?: ReactNode;
}) {
  const currentRating = data.ratings.find(r => r.board_size === BOARD_SIZE);
  const history = data.ratingHistory.filter(h => h.board_size === BOARD_SIZE);
  const games = data.games.filter(g => g.board_size === BOARD_SIZE);

  return (
    <div className={`mx-auto max-w-measure box-content px-6 flex flex-col gap-7 ${className}`}>
      <ProfileHeader profile={profile} eyebrow={eyebrow} action={action} />
      <StatsCard rating={currentRating} />
      {history.length > 1 && <RatingChart history={history} />}
      {/* Sections (games, then the app's pages) sit equally apart. */}
      <div className="mt-6">
        <GameHistory games={games} userId={profile.id} />
      </div>
      {children}
    </div>
  );
}
