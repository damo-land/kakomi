import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json();
  const { player_r, player_b, board_size } = body;

  if (!player_r || !player_b || player_r === player_b) {
    return NextResponse.json({ error: 'Invalid players' }, { status: 400 });
  }

  // Verify the requesting user is one of the players
  if (user.id !== player_r && user.id !== player_b) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const admin = createAdminClient();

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
  const handicaps: Record<string, number> = {};
  if (handicap > 0) {
    if (rR < rB) handicaps['R'] = handicap;
    else handicaps['B'] = handicap;
  }

  // Randomly swap colors
  const swap = Math.random() < 0.5;
  const finalR = swap ? player_b : player_r;
  const finalB = swap ? player_r : player_b;

  const { data: game, error } = await admin
    .from('games')
    .insert({
      board_size: board_size || 7,
      player_count: 2,
      status: 'waiting',
      player_r: finalR,
      player_b: finalB,
      handicaps,
      time_limit: 90,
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
  });
}
