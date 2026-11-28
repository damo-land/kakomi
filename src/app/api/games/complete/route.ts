import { NextResponse } from 'next/server';
import { getAuthedClient, createAdminClient } from '@/lib/supabase/server';
import { glicko2Update, defaultRating, type GlickoPlayer, type GlickoResult } from '@/lib/rating/glicko2';
import { pairOutcome } from '@/lib/rating/outcome';

export async function POST(request: Request) {
  const supabase = await getAuthedClient(request);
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

  // Idempotency: both players' clients call this endpoint when the game ends.
  // If rating_history already has entries for this game, ratings were already
  // processed — return early to prevent double-updates.
  const { count } = await admin
    .from('rating_history')
    .select('id', { count: 'exact', head: true })
    .eq('game_id', gameId);

  if (count && count > 0) {
    return NextResponse.json({ already_processed: true });
  }

  // Collect all player IDs and their colors
  const playerSlots: { color: string; userId: string }[] = [];
  if (game.player_r) playerSlots.push({ color: 'R', userId: game.player_r });
  if (game.player_b) playerSlots.push({ color: 'B', userId: game.player_b });
  if (game.player_g) playerSlots.push({ color: 'G', userId: game.player_g });
  if (game.player_y) playerSlots.push({ color: 'Y', userId: game.player_y });

  // Verify the requesting user is a player
  if (!playerSlots.some(p => p.userId === user.id)) {
    return NextResponse.json({ error: 'Not a player in this game' }, { status: 403 });
  }

  const boardSize = game.board_size;
  const finalScores: Record<string, number> = game.final_scores || {};
  const handicaps: Record<string, number> = game.handicaps || {};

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

  // Get ratings for all players
  const ratings: Record<string, Awaited<ReturnType<typeof getOrCreateRating>>> = {};
  for (const p of playerSlots) {
    ratings[p.color] = await getOrCreateRating(p.userId);
  }

  // Pairwise results come from the recorded winner first, then final scores
  // (which include handicap). See pairOutcome.
  const seatColors = playerSlots.map(p => p.color);
  const totalHandicap = Object.values(handicaps).reduce((sum: number, v: number) => sum + Math.abs(v), 0);

  // Build Glicko results for each player (pairwise against every other player)
  const playerResults: Record<string, { glicko: GlickoPlayer; results: GlickoResult[] }> = {};
  const winCounts: Record<string, number> = {};
  const lossCounts: Record<string, number> = {};
  const drawCounts: Record<string, number> = {};

  for (const p of playerSlots) {
    playerResults[p.color] = {
      glicko: { rating: ratings[p.color].rating, rd: ratings[p.color].rd, volatility: ratings[p.color].volatility },
      results: [],
    };
    winCounts[p.color] = 0;
    lossCounts[p.color] = 0;
    drawCounts[p.color] = 0;
  }

  // For each pair, determine score
  for (let i = 0; i < playerSlots.length; i++) {
    for (let j = i + 1; j < playerSlots.length; j++) {
      const a = playerSlots[i];
      const b = playerSlots[j];
      // The recorded winner decides (tiebreak, resignation); see pairOutcome.
      const outcomeA = pairOutcome(a.color, b.color, game.winner, finalScores, seatColors);

      let pairScoreA: number = outcomeA;
      let pairScoreB: number = 1 - outcomeA;

      if (outcomeA === 1) {
        winCounts[a.color]++;
        lossCounts[b.color]++;
      } else if (outcomeA === 0) {
        lossCounts[a.color]++;
        winCounts[b.color]++;
      } else {
        drawCounts[a.color]++;
        drawCounts[b.color]++;
      }

      // Dampen for handicap
      if (totalHandicap > 0) {
        const dampening = 1 / (1 + totalHandicap * 0.15);
        pairScoreA = 0.5 + (pairScoreA - 0.5) * dampening;
        pairScoreB = 0.5 + (pairScoreB - 0.5) * dampening;
      }

      playerResults[a.color].results.push({
        opponent: playerResults[b.color].glicko,
        score: pairScoreA,
      });
      playerResults[b.color].results.push({
        opponent: playerResults[a.color].glicko,
        score: pairScoreB,
      });
    }
  }

  // Compute new ratings
  const response: Record<string, { before: number; after: number; change: number }> = {};
  const ratingUpdates: PromiseLike<unknown>[] = [];
  const historyInserts: { user_id: string; board_size: number; rating: number; rd: number; game_id: string }[] = [];

  for (const p of playerSlots) {
    const pr = playerResults[p.color];
    const newRating = glicko2Update(pr.glicko, pr.results);
    const oldData = ratings[p.color];

    response[`player${p.color}`] = {
      before: pr.glicko.rating,
      after: newRating.rating,
      change: newRating.rating - pr.glicko.rating,
    };

    ratingUpdates.push(
      admin
        .from('ratings')
        .update({
          rating: newRating.rating,
          rd: newRating.rd,
          volatility: newRating.volatility,
          games_played: oldData.games_played + 1,
          wins: oldData.wins + winCounts[p.color],
          losses: oldData.losses + lossCounts[p.color],
          draws: oldData.draws + drawCounts[p.color],
          last_game_at: new Date().toISOString(),
        })
        .eq('user_id', p.userId)
        .eq('board_size', boardSize),
    );

    historyInserts.push({
      user_id: p.userId,
      board_size: boardSize,
      rating: newRating.rating,
      rd: newRating.rd,
      game_id: gameId,
    });
  }

  // Insert history FIRST — this acts as the atomic claim for rating processing.
  // The unique constraint on (game_id, user_id) in rating_history means a concurrent
  // second call will fail here and return early, preventing double rating updates.
  const { error: historyError } = await admin.from('rating_history').insert(historyInserts);
  if (historyError) {
    return NextResponse.json({ already_processed: true });
  }

  await Promise.all(ratingUpdates);

  return NextResponse.json(response);
}
