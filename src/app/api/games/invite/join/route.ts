import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json();
  const { code } = body;

  if (!code || typeof code !== 'string') {
    return NextResponse.json({ error: 'Invalid invite code' }, { status: 400 });
  }

  const admin = createAdminClient();

  // Fetch the invite game
  const { data: game, error } = await admin
    .from('games')
    .select('id, board_size, status, player_r, player_b')
    .eq('invite_code', code.toUpperCase())
    .single();

  if (error || !game) {
    return NextResponse.json({ error: 'Invite not found' }, { status: 404 });
  }

  if (game.status !== 'waiting' || game.player_b !== null) {
    return NextResponse.json({ error: 'This invite is no longer available' }, { status: 410 });
  }

  if (game.player_r === user.id) {
    return NextResponse.json({ error: 'Cannot join your own invite' }, { status: 400 });
  }

  // Get ratings for both players
  const { data: creatorRating } = await admin
    .from('ratings')
    .select('rating')
    .eq('user_id', game.player_r)
    .eq('board_size', game.board_size)
    .single();

  const { data: joinerRating } = await admin
    .from('ratings')
    .select('rating')
    .eq('user_id', user.id)
    .eq('board_size', game.board_size)
    .single();

  const creatorR = creatorRating?.rating ?? 1000;
  const joinerR = joinerRating?.rating ?? 1000;

  // Calculate handicap
  const ratingDiff = Math.abs(creatorR - joinerR);
  const handicap = ratingDiff > 300 ? Math.floor((ratingDiff - 300) / 100) : 0;
  const handicaps: Record<string, number> = {};

  // Randomly assign colors
  const creatorIsR = Math.random() < 0.5;
  const playerR = creatorIsR ? game.player_r : user.id;
  const playerB = creatorIsR ? user.id : game.player_r;

  if (handicap > 0) {
    // Give handicap to weaker player
    if (creatorR < joinerR) {
      handicaps[creatorIsR ? 'R' : 'B'] = handicap;
    } else {
      handicaps[creatorIsR ? 'B' : 'R'] = handicap;
    }
  }

  // Update game with joiner (admin client bypasses RLS)
  const { error: updateError } = await admin
    .from('games')
    .update({
      player_r: playerR,
      player_b: playerB,
      handicaps,
    })
    .eq('id', game.id);

  if (updateError) {
    return NextResponse.json({ error: 'Failed to join game' }, { status: 500 });
  }

  // Determine joiner's color
  const localPlayer = playerR === user.id ? 'R' : 'B';

  return NextResponse.json({ gameId: game.id, localPlayer });
}
