import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';

export async function GET() {
  // Get current user to exclude their own games
  let currentUserId: string | null = null;
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    currentUserId = user?.id ?? null;
  } catch {
    // not signed in
  }

  const admin = createAdminClient();

  let query = admin
    .from('games')
    .select('id, board_size, invite_code, player_r, created_at')
    .eq('status', 'waiting')
    .is('player_b', null)
    .not('invite_code', 'is', null)
    .order('created_at', { ascending: false })
    .limit(10);

  if (currentUserId) {
    query = query.neq('player_r', currentUserId);
  }

  const { data: games, error } = await query;

  if (error) {
    return NextResponse.json({ games: [] });
  }

  // Fetch creator profiles
  const creatorIds = (games || []).map(g => g.player_r).filter(Boolean) as string[];
  let profiles: Record<string, { display_name: string | null; username: string }> = {};

  if (creatorIds.length > 0) {
    const { data: profileData } = await admin
      .from('profiles')
      .select('id, display_name, username')
      .in('id', creatorIds);

    if (profileData) {
      for (const p of profileData) {
        profiles[p.id] = { display_name: p.display_name, username: p.username };
      }
    }
  }

  const openGames = (games || []).map(g => ({
    id: g.id,
    invite_code: g.invite_code,
    board_size: g.board_size,
    creator: profiles[g.player_r as string] || { display_name: null, username: 'Unknown' },
    created_at: g.created_at,
  }));

  return NextResponse.json({ games: openGames });
}
