import { NextResponse } from 'next/server';
import { getAuthedClient, createAdminClient } from '@/lib/supabase/server';
import { TURN_TIME_SECONDS } from '@/lib/types';

export async function POST(request: Request) {
  const supabase = await getAuthedClient(request);
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json();
  const { player_r, player_b, player_g, player_y, board_size } = body;

  // Collect all players
  const allPlayers = [player_r, player_b, player_g, player_y].filter(Boolean) as string[];
  const playerCount = allPlayers.length;

  if (playerCount < 2 || new Set(allPlayers).size !== playerCount) {
    return NextResponse.json({ error: 'Invalid players' }, { status: 400 });
  }

  // Verify the requesting user is one of the players
  if (!allPlayers.includes(user.id)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const admin = createAdminClient();

  // For 2-player games, calculate handicaps and swap colors
  let finalR = player_r;
  let finalB = player_b;
  const finalG = player_g || null;
  const finalY = player_y || null;
  const handicaps: Record<string, number> = {};

  if (playerCount === 2) {
    // Get ratings for handicap calculation
    const { data: ratingR } = await admin
      .from('ratings')
      .select('rating')
      .eq('user_id', player_r)
      .eq('board_size', board_size || 7)
      .single();

    const { data: ratingB } = await admin
      .from('ratings')
      .select('rating')
      .eq('user_id', player_b)
      .eq('board_size', board_size || 7)
      .single();

    const rR = ratingR?.rating ?? 1000;
    const rB = ratingB?.rating ?? 1000;

    const ratingDiff = Math.abs(rR - rB);
    const handicap = ratingDiff > 300 ? Math.floor((ratingDiff - 300) / 100) : 0;

    // Swap colors first, then assign handicap to the weaker player's final slot
    const swap = Math.random() < 0.5;
    finalR = swap ? player_b : player_r;
    finalB = swap ? player_r : player_b;

    if (handicap > 0) {
      if (rR < rB) {
        handicaps[swap ? 'B' : 'R'] = handicap; // original R (weaker) now in B if swapped
      } else {
        handicaps[swap ? 'R' : 'B'] = handicap; // original B (weaker) now in R if swapped
      }
    }
  }

  const { data: game, error } = await admin
    .from('games')
    .insert({
      board_size: board_size || 7,
      player_count: playerCount,
      status: 'waiting',
      player_r: finalR,
      player_b: finalB,
      player_g: finalG,
      player_y: finalY,
      handicaps,
      time_limit: TURN_TIME_SECONDS,
      rated: true,
    })
    .select('id')
    .single();

  if (error || !game) {
    return NextResponse.json({ error: 'Failed to create rematch' }, { status: 500 });
  }

  return NextResponse.json({
    gameId: game.id,
    player_r: finalR,
    player_b: finalB,
    player_g: finalG,
    player_y: finalY,
  });
}
