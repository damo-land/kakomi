import { NextResponse } from 'next/server';
import { getAuthedClient, createAdminClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  // Get current user to exclude their own games
  let currentUserId: string | null = null;
  try {
    const supabase = await getAuthedClient(request);
    const { data: { user } } = await supabase.auth.getUser();
    currentUserId = user?.id ?? null;
  } catch {
    // not signed in
  }

  const admin = createAdminClient();

  // Fetch all waiting games with invite codes that still have open slots
  // Exclude games older than 30 minutes (likely abandoned without cancellation)
  const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();

  const { data: games, error } = await admin
    .from('games')
    .select('id, board_size, player_count, invite_code, player_r, player_b, player_g, player_y, created_at')
    .eq('status', 'waiting')
    .not('invite_code', 'is', null)
    .gte('created_at', thirtyMinAgo)
    .order('created_at', { ascending: false })
    .limit(20);

  if (error) {
    return NextResponse.json({ games: [] });
  }

  // Filter to games that have open slots and exclude current user's games
  const filtered = (games || []).filter(g => {
    // Exclude games where current user is already a player
    if (currentUserId) {
      const players = [g.player_r, g.player_b, g.player_g, g.player_y];
      if (players.includes(currentUserId)) return false;
    }

    // Check if game has open slots based on player_count
    const filledCount = [g.player_r, g.player_b, g.player_g, g.player_y].filter(Boolean).length;
    return filledCount < g.player_count;
  });

  // Fetch creator profiles
  const creatorIds = filtered.map(g => g.player_r).filter(Boolean) as string[];
  const profiles: Record<string, { display_name: string | null; username: string }> = {};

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

  const openGames = filtered.map(g => {
    const playersJoined = [g.player_r, g.player_b, g.player_g, g.player_y].filter(Boolean).length;
    return {
      id: g.id,
      invite_code: g.invite_code,
      board_size: g.board_size,
      player_count: g.player_count,
      players_joined: playersJoined,
      creator: profiles[g.player_r as string] || { display_name: null, username: 'Unknown' },
      created_at: g.created_at,
    };
  });

  return NextResponse.json({ games: openGames });
}
