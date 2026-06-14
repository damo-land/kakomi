import { NextResponse } from 'next/server';
import { getAuthedClient } from '@/lib/supabase/server';
import { TURN_TIME_SECONDS } from '@/lib/types';

export async function POST(request: Request) {
  const supabase = await getAuthedClient(request);
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json();
  const { board_size } = body;

  if (![7].includes(board_size)) {
    return NextResponse.json({ error: 'Invalid board size' }, { status: 400 });
  }

  // Get the user's rating for this board size
  const { data: rating } = await supabase
    .from('ratings')
    .select('rating')
    .eq('user_id', user.id)
    .eq('board_size', board_size)
    .single();

  const userRating = rating?.rating ?? 1000;

  // Check if user is already in queue
  const { data: existingEntry } = await supabase
    .from('matchmaking_queue')
    .select('*')
    .eq('user_id', user.id)
    .eq('status', 'waiting')
    .single();

  if (existingEntry) {
    return NextResponse.json({ queued: true, queueId: existingEntry.id });
  }

  // Look for a match — try rating brackets, then widen
  const brackets = [150, 300, 500, 10000]; // last one = accept anyone

  for (const bracket of brackets) {
    const { data: candidates } = await supabase
      .from('matchmaking_queue')
      .select('*')
      .eq('board_size', board_size)
      .eq('status', 'waiting')
      .neq('user_id', user.id)
      .gte('rating', userRating - bracket)
      .lte('rating', userRating + bracket)
      .order('joined_at', { ascending: true })
      .limit(1);

    if (candidates && candidates.length > 0) {
      const opponent = candidates[0];

      // Atomically claim the opponent's queue slot before creating the game.
      // Two concurrent matchers could both find the same candidate; the condition
      // .eq('status', 'waiting') ensures only one succeeds.
      const { data: claimed } = await supabase
        .from('matchmaking_queue')
        .update({ status: 'matched', matched_game_id: null })
        .eq('id', opponent.id)
        .eq('status', 'waiting')
        .select('id');

      if (!claimed || claimed.length === 0) {
        // Opponent was claimed by a concurrent user — try the next bracket
        continue;
      }

      // Randomly assign colors
      const userIsR = Math.random() < 0.5;
      const playerR = userIsR ? user.id : opponent.user_id;
      const playerB = userIsR ? opponent.user_id : user.id;

      // Calculate handicap for large rating gaps
      const ratingDiff = Math.abs(userRating - opponent.rating);
      const handicap = ratingDiff > 300 ? Math.floor((ratingDiff - 300) / 100) : 0;
      const handicaps: Record<string, number> = {};
      if (handicap > 0) {
        // Give handicap to the weaker player's actual slot
        if (userRating < opponent.rating) {
          handicaps[userIsR ? 'R' : 'B'] = handicap; // user is weaker
        } else {
          handicaps[userIsR ? 'B' : 'R'] = handicap; // opponent is weaker
        }
      }

      // Create the game
      const { data: game, error: gameError } = await supabase
        .from('games')
        .insert({
          board_size,
          player_count: 2,
          status: 'waiting',
          player_r: playerR,
          player_b: playerB,
          handicaps,
          time_limit: TURN_TIME_SECONDS,
          rated: true,
        })
        .select()
        .single();

      if (gameError || !game) {
        // Release the claim so the opponent can match with someone else
        await supabase
          .from('matchmaking_queue')
          .update({ status: 'waiting', matched_game_id: null })
          .eq('id', opponent.id);
        return NextResponse.json({ error: 'Failed to create game' }, { status: 500 });
      }

      // Record the actual game ID on the opponent's queue entry
      await supabase
        .from('matchmaking_queue')
        .update({ matched_game_id: game.id })
        .eq('id', opponent.id);

      return NextResponse.json({
        matched: true,
        gameId: game.id,
        localPlayer: userIsR ? 'R' : 'B',
      });
    }
  }

  // No match found, join the queue
  const { data: queueEntry, error: queueError } = await supabase
    .from('matchmaking_queue')
    .insert({
      user_id: user.id,
      board_size,
      rating: userRating,
    })
    .select()
    .single();

  if (queueError) {
    return NextResponse.json({ error: 'Failed to join queue' }, { status: 500 });
  }

  return NextResponse.json({ queued: true, queueId: queueEntry.id });
}

export async function DELETE(request: Request) {
  const supabase = await getAuthedClient(request);
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  await supabase
    .from('matchmaking_queue')
    .delete()
    .eq('user_id', user.id)
    .eq('status', 'waiting');

  return NextResponse.json({ ok: true });
}
