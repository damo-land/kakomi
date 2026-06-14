import { NextResponse } from 'next/server';
import { getAuthedClient, createAdminClient } from '@/lib/supabase/server';

// Slot order for filling players beyond the creator (R)
const SLOT_ORDER = ['player_b', 'player_g', 'player_y'] as const;
const SLOT_COLORS: Record<string, string> = { player_b: 'B', player_g: 'G', player_y: 'Y' };

export async function POST(request: Request) {
  const supabase = await getAuthedClient(request);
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

  // Fetch the invite game with all player slots
  const { data: game, error } = await admin
    .from('games')
    .select('id, board_size, player_count, status, player_r, player_b, player_g, player_y')
    .eq('invite_code', code.toUpperCase())
    .single();

  if (error || !game) {
    return NextResponse.json({ error: 'Invite not found' }, { status: 404 });
  }

  if (game.status !== 'waiting') {
    return NextResponse.json({ error: 'This invite is no longer available' }, { status: 410 });
  }

  // Check if user is already in the game
  const existingPlayers = [game.player_r, game.player_b, game.player_g, game.player_y].filter(Boolean);
  if (existingPlayers.includes(user.id)) {
    return NextResponse.json({ error: 'You are already in this game' }, { status: 400 });
  }

  // Find the first empty slot (up to player_count - 1 since R is filled)
  const slotsNeeded = game.player_count - 1; // how many non-R slots
  let assignedSlot: string | null = null;

  for (let i = 0; i < slotsNeeded; i++) {
    const slot = SLOT_ORDER[i];
    if (game[slot] === null) {
      assignedSlot = slot;
      break;
    }
  }

  if (!assignedSlot) {
    return NextResponse.json({ error: 'This game is full' }, { status: 410 });
  }

  const assignedColor = SLOT_COLORS[assignedSlot];

  // Check if this is the last player (game will be full after this join)
  const filledAfterJoin = existingPlayers.length + 1;
  const gameFull = filledAfterJoin >= game.player_count;

  // For 2-player games, do the color randomization and handicap logic
  if (game.player_count === 2) {
    // Get ratings for handicap calculation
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

    const ratingDiff = Math.abs(creatorR - joinerR);
    const handicap = ratingDiff > 300 ? Math.floor((ratingDiff - 300) / 100) : 0;
    const handicaps: Record<string, number> = {};

    // Randomly assign colors for 2-player games
    const creatorIsR = Math.random() < 0.5;
    const playerR = creatorIsR ? game.player_r : user.id;
    const playerB = creatorIsR ? user.id : game.player_r;

    if (handicap > 0) {
      if (creatorR < joinerR) {
        handicaps[creatorIsR ? 'R' : 'B'] = handicap;
      } else {
        handicaps[creatorIsR ? 'B' : 'R'] = handicap;
      }
    }

    // Guard against concurrent joiners: only succeed if player_b is still empty.
    const { data: updateResult, error: updateError } = await admin
      .from('games')
      .update({ player_r: playerR, player_b: playerB, handicaps })
      .eq('id', game.id)
      .is('player_b', null)
      .select('id');

    if (updateError) {
      return NextResponse.json({ error: 'Failed to join game' }, { status: 500 });
    }

    if (!updateResult || updateResult.length === 0) {
      return NextResponse.json({ error: 'Game slot was taken — please try again' }, { status: 409 });
    }

    const localPlayer = playerR === user.id ? 'R' : 'B';
    return NextResponse.json({ gameId: game.id, localPlayer });
  }

  // For 3-4 player games: assign to next slot, no color randomization.
  // Use .is(assignedSlot, null) so two concurrent joiners can't both claim the same slot.
  const update: Record<string, unknown> = { [assignedSlot]: user.id };

  const { data: updateResult, error: updateError } = await admin
    .from('games')
    .update(update)
    .eq('id', game.id)
    .is(assignedSlot, null)
    .select('id');

  if (updateError) {
    return NextResponse.json({ error: 'Failed to join game' }, { status: 500 });
  }

  if (!updateResult || updateResult.length === 0) {
    return NextResponse.json({ error: 'Game slot was taken — please try again' }, { status: 409 });
  }

  return NextResponse.json({ gameId: game.id, localPlayer: assignedColor, gameFull });
}
