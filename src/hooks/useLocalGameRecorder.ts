'use client';

import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { GameState, PlayerColor, AIDifficulty } from '@/lib/types';
import { glicko2Update, defaultRating, type GlickoPlayer } from '@/lib/rating/glicko2';

/** Virtual ratings for AI opponents (low RD = stable known strength) */
const AI_RATINGS: Record<AIDifficulty, GlickoPlayer> = {
  beginner:  { rating: 1100, rd: 50, volatility: 0.02 },
  advanced:  { rating: 1500, rd: 50, volatility: 0.02 },
  expert:    { rating: 1900, rd: 50, volatility: 0.02 },
};

/** AI games contribute at 40% weight — meaningful but less than human games */
const AI_DAMPENING = 0.40;

export interface RatingChange {
  before: number;
  after: number;
  change: number;
}

async function updateLocalRating(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  humanColor: PlayerColor,
  state: GameState,
  aiDifficulty: AIDifficulty,
): Promise<RatingChange> {
  const boardSize = state.boardSize;

  // Fetch or create user's rating for this board size
  const { data: existing } = await supabase
    .from('ratings')
    .select('*')
    .eq('user_id', userId)
    .eq('board_size', boardSize)
    .single();

  const player: GlickoPlayer = existing
    ? { rating: existing.rating, rd: existing.rd, volatility: existing.volatility }
    : defaultRating();

  const stats = existing
    ? { games_played: existing.games_played, wins: existing.wins, losses: existing.losses, draws: existing.draws }
    : { games_played: 0, wins: 0, losses: 0, draws: 0 };

  // Determine raw score
  let score: number;
  const isDraw = state.winner === 'draw';
  const humanWon = state.winner === humanColor;
  if (isDraw) {
    score = 0.5;
  } else if (humanWon) {
    score = 1;
  } else {
    score = 0;
  }

  // Apply AI dampening — pull toward 0.5
  const dampenedScore = 0.5 + (score - 0.5) * AI_DAMPENING;

  const aiPlayer = AI_RATINGS[aiDifficulty];
  const rawNewRating = glicko2Update(player, [{ opponent: aiPlayer, score: dampenedScore }]);

  // Clamp: wins never decrease rating, losses never increase it
  let clampedRating = rawNewRating.rating;
  if (humanWon && clampedRating < player.rating) {
    clampedRating = player.rating;
  } else if (!isDraw && !humanWon && clampedRating > player.rating) {
    clampedRating = player.rating;
  }
  const newRating = { ...rawNewRating, rating: clampedRating };

  const updateData = {
    rating: newRating.rating,
    rd: newRating.rd,
    volatility: newRating.volatility,
    games_played: stats.games_played + 1,
    wins: stats.wins + (humanWon ? 1 : 0),
    losses: stats.losses + (!isDraw && !humanWon ? 1 : 0),
    draws: stats.draws + (isDraw ? 1 : 0),
    last_game_at: new Date().toISOString(),
  };

  if (existing) {
    await supabase
      .from('ratings')
      .update(updateData)
      .eq('user_id', userId)
      .eq('board_size', boardSize);
  } else {
    await supabase
      .from('ratings')
      .insert({
        user_id: userId,
        board_size: boardSize,
        ...updateData,
      });
  }

  return {
    before: player.rating,
    after: newRating.rating,
    change: Math.round(newRating.rating - player.rating),
  };
}

/** Whether a finished local match can be recorded for one signed-in human:
 *  2 players, at least one of them human. */
export function isRecordableLocalGame(state: GameState): boolean {
  if (state.mode !== 'local' || state.phase !== 'finished' || state.players.length !== 2) return false;
  return state.players.some(p => state.aiConfig[p] === undefined);
}

/**
 * Record one finished local match for `userId`: the game row, and for a match
 * against the bot the rating update. Returns the rating change (vs the bot),
 * else null. Shared by the live recorder and the claim of a match finished
 * signed out (see LocalGameProvider).
 */
export async function recordLocalGame(state: GameState, userId: string): Promise<RatingChange | null> {
  if (!isRecordableLocalGame(state)) return null;
  const humanPlayers = state.players.filter(p => state.aiConfig[p] === undefined);
  // For local human-vs-human, only record once (for the first human)
  const isVsAI = humanPlayers.length === 1;
  const humanColor = humanPlayers[0];

  const finalScores: Record<string, number> = {};
  for (const p of state.players) finalScores[p] = state.scores[p] ?? 0;

  const aiPlayer = state.players.find(p => state.aiConfig[p] !== undefined);
  const aiDifficulty = aiPlayer ? state.aiConfig[aiPlayer] : undefined;

  const supabase = createClient();
  const { data, error } = await supabase
    .from('games')
    .insert({
      board_size: state.boardSize,
      player_count: 2,
      status: 'completed',
      winner: state.winner,
      player_r: humanColor === 'R' ? userId : null,
      player_b: humanColor === 'B' ? userId : null,
      handicaps: state.handicaps,
      time_limit: state.turnTimeLimit,
      final_scores: finalScores,
      moves: [],
      rated: false,
      completed_at: new Date().toISOString(),
    })
    .select()
    .single();
  if (error || !data) {
    console.error('[recordLocalGame] Failed to save game:', error);
    return null;
  }
  if (!isVsAI || !aiDifficulty) return null;
  return updateLocalRating(supabase, userId, humanColor, state, aiDifficulty);
}

/**
 * Records completed local games (vs AI) to Supabase when the user is signed in.
 * Returns rating change info for display in GameOverPanel.
 */
export function useLocalGameRecorder(state: GameState, userId: string | undefined) {
  const hasRecorded = useRef(false);
  const prevPhase = useRef(state.phase);
  const [ratingChange, setRatingChange] = useState<RatingChange | null>(null);

  // Reset when a new game starts (phase transitions away from 'finished')
  useEffect(() => {
    if (prevPhase.current === 'finished' && state.phase !== 'finished') {
      hasRecorded.current = false;
      queueMicrotask(() => setRatingChange(null));
    }
    prevPhase.current = state.phase;
  }, [state.phase]);

  useEffect(() => {
    if (!userId || hasRecorded.current || !isRecordableLocalGame(state)) return;
    hasRecorded.current = true;
    recordLocalGame(state, userId)
      .then(change => { if (change) setRatingChange(change); })
      .catch(err => console.error('[useLocalGameRecorder] Recording failed:', err));
  }, [userId, state]);

  return { ratingChange };
}
