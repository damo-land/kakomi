'use client';

import { useEffect, useState, use } from 'react';
import { useLocale } from 'next-intl';
import { LOCALE_META } from '@/i18n/locales';
import type { Locale } from '@/i18n/routing';
import { createClient } from '@/lib/supabase/client';
import { NavShell } from '@/components/NavShell';
import { ScreenHead } from '@/components/brand/ScreenHead';
import { TextLink } from '@/components/brand/TextLink';
import { Spinner } from '@/components/Spinner';
import { StatsCard } from '@/components/profile/StatsCard';
import { GameHistory } from '@/components/profile/GameHistory';
import { RatingChart } from '@/components/profile/RatingChart';
import type { Profile, Rating, GameRecord } from '@/lib/supabase/types';

export default function PublicProfilePage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = use(params);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ratings, setRatings] = useState<Rating[]>([]);
  const [games, setGames] = useState<GameRecord[]>([]);
  const [ratingHistory, setRatingHistory] = useState<{ rating: number; created_at: string; board_size: number }[]>([]);
  const selectedBoardSize = 7;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const dateLocale = LOCALE_META[useLocale() as Locale].dateLocale;

  useEffect(() => {
    const supabase = createClient();

    supabase
      .from('profiles')
      .select('*')
      .eq('username', username)
      .single()
      .then(({ data, error: err }: { data: unknown; error: unknown }) => {
        if (err || !data) {
          setError('Player not found');
          setLoading(false);
          return;
        }
        const profileData = data as Profile;
        setProfile(profileData);

        Promise.all([
          supabase.from('ratings').select('*').eq('user_id', profileData.id),
          supabase
            .from('games')
            .select('*')
            .or(`player_r.eq.${profileData.id},player_b.eq.${profileData.id}`)
            .eq('status', 'completed')
            .order('completed_at', { ascending: false })
            .limit(50),
          supabase
            .from('rating_history')
            .select('rating, created_at, board_size')
            .eq('user_id', profileData.id)
            .order('created_at', { ascending: true }),
        ]).then(([ratingsRes, gamesRes, historyRes]) => {
          setRatings(ratingsRes.data || []);
          setGames((gamesRes.data as GameRecord[]) || []);
          setRatingHistory(historyRes.data || []);
          setLoading(false);
        });
      });
  }, [username]);

  if (loading) {
    return (
      <NavShell>
        <div className="flex items-center justify-center h-full">
          <Spinner />
        </div>
      </NavShell>
    );
  }

  if (error || !profile) {
    return (
      <NavShell>
        <div className="max-w-lg mx-auto px-6 py-10 flex flex-col gap-5">
          <ScreenHead eyebrow="Profile">{error || 'No player by that name'}</ScreenHead>
          <div>
            <TextLink href="/" arrow="back">back to the board</TextLink>
          </div>
        </div>
      </NavShell>
    );
  }

  const currentRating = ratings.find(r => r.board_size === selectedBoardSize);
  const filteredHistory = ratingHistory.filter(h => h.board_size === selectedBoardSize);

  return (
    <NavShell>
      <div className="max-w-2xl mx-auto px-6 py-10 flex flex-col gap-7">
        <ScreenHead
          eyebrow={`@${profile.username} · joined ${new Date(profile.created_at).toLocaleDateString(dateLocale, { month: 'long', year: 'numeric' })}`}
        >
          {profile.display_name || profile.username}
        </ScreenHead>

        <StatsCard rating={currentRating} />

        {filteredHistory.length > 1 && <RatingChart history={filteredHistory} />}

        <GameHistory games={games} userId={profile.id} />
      </div>
    </NavShell>
  );
}
