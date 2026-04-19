import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';
import { glicko2Update, defaultRating, type GlickoPlayer, type GlickoResult } from '@/lib/rating/glicko2';

export async function POST(request: Request) {
  const supabase = await createClient();
  const admin = createAdminClient(); // Use admin client for rating writes (bypasses RLS)
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json();
  const { gameId } = body;

  if (!gameId) {
    return NextResponse.json({ error: 'Missing gameId' }, { status: 400 });
  }

  // Fetch the game
  const { data: game, error: gameError } = await supabase
    .from('games')
    .select('*')
    .eq('id', gameId)
    .single();

  if (gameError || !game) {
    return NextResponse.json({ error: 'Game not found' }, { status: 404 });
  }

  if (game.status !== 'completed' || !game.rated) {
    return NextResponse.json({ error: 'Game is not completed or not rated' }, { status: 400 });
  }

  // Verify the requesting user is a player
  if (game.player_r !== user.id && game.player_b !== user.id) {
    return NextResponse.json({ error: 'Not a player in this game' }, { status: 403 });
  }

  // Fetch or create ratings for both players
  const boardSize = game.board_size;

  async function getOrCreateRating(userId: string): Promise<{ id: string } & GlickoPlayer & { games_played: number; wins: number; losses: number; draws: number }> {
    const { data: existing } = await admin
      .from('ratings')
      .select('*')
      .eq('user_id', userId)
      .eq('board_size', boardSize)
      .single();

    if (existing) {
      return {
        id: existing.id,
        rating: existing.rating,
        rd: existing.rd,
        volatility: existing.volatility,
        games_played: existing.games_played,
        wins: existing.wins,
        losses: existing.losses,
        draws: existing.draws,
      };
    }

    const def = defaultRating();
    const { data: created } = await admin
      .from('ratings')
      .insert({
        user_id: userId,
        board_size: boardSize,
        ...def,
      })
      .select()
      .single();

    return {
      id: created!.id,
      ...def,
      games_played: 0,
      wins: 0,
      losses: 0,
      draws: 0,
    };
  }

  const ratingR = await getOrCreateRating(game.player_r);
  const ratingB = await getOrCreateRating(game.player_b);

  // Determine results
  let scoreR: number;
  let scoreB: number;

  if (game.winner === 'draw') {
    scoreR = 0.5;
    scoreB = 0.5;
  } else if (game.winner === 'R') {
    scoreR = 1;
    scoreB = 0;
  } else {
    scoreR = 0;
    scoreB = 1;
  }

  // Update ratings
  const playerR: GlickoPlayer = { rating: ratingR.rating, rd: ratingR.rd, volatility: ratingR.volatility };
  const playerB: GlickoPlayer = { rating: ratingB.rating, rd: ratingB.rd, volatility: ratingB.volatility };

  const newRatingR = glicko2Update(playerR, [{ opponent: playerB, score: scoreR }]);
  const newRatingB = glicko2Update(playerB, [{ opponent: playerR, score: scoreB }]);

  // Determine result type for stats
  const rWin = scoreR === 1 ? 1 : 0;
  const rLoss = scoreR === 0 ? 1 : 0;
  const rDraw = scoreR === 0.5 ? 1 : 0;

  // Update both ratings in the database (using admin client to bypass RLS)
  await Promise.all([
    admin
      .from('ratings')
      .update({
        rating: newRatingR.rating,
        rd: newRatingR.rd,
        volatility: newRatingR.volatility,
        games_played: ratingR.games_played + 1,
        wins: ratingR.wins + rWin,
        losses: ratingR.losses + rLoss,
        draws: ratingR.draws + rDraw,
        last_game_at: new Date().toISOString(),
      })
      .eq('user_id', game.player_r)
      .eq('board_size', boardSize),

    admin
      .from('ratings')
      .update({
        rating: newRatingB.rating,
        rd: newRatingB.rd,
        volatility: newRatingB.volatility,
        games_played: ratingB.games_played + 1,
        wins: ratingB.wins + (1 - rWin - rDraw),
        losses: ratingB.losses + (1 - (1 - rWin - rDraw) - rDraw),
        draws: ratingB.draws + rDraw,
        last_game_at: new Date().toISOString(),
      })
      .eq('user_id', game.player_b)
      .eq('board_size', boardSize),

    // Record rating history for both players
    admin.from('rating_history').insert([
      {
        user_id: game.player_r,
        board_size: boardSize,
        rating: newRatingR.rating,
        rd: newRatingR.rd,
        game_id: gameId,
      },
      {
        user_id: game.player_b,
        board_size: boardSize,
        rating: newRatingB.rating,
        rd: newRatingB.rd,
        game_id: gameId,
      },
    ]),
  ]);

  return NextResponse.json({
    playerR: { before: playerR.rating, after: newRatingR.rating, change: newRatingR.rating - playerR.rating },
    playerB: { before: playerB.rating, after: newRatingB.rating, change: newRatingB.rating - playerB.rating },
  });
}
