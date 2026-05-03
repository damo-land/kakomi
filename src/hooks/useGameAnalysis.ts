'use client';

import { useState, useEffect, useRef } from 'react';
import { Cell, GameState, PlayerColor } from '@/lib/types';

export type MoveQuality = 'excellent' | 'great' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export interface MoveEvaluation {
  player: PlayerColor;
  /** Value (win%) after this move from player 1's perspective, range [-1, 1] */
  valueAfter: number;
  /** Value before this move */
  valueBefore: number;
  /** How much value the player lost (0 = best move, positive = worse) */
  valueDrop: number;
  quality: MoveQuality;
}

export interface GameAnalysis {
  /** Win% from player 1's perspective at each board position, range [-1, 1] */
  values: number[];
  /** Evaluation for each move */
  moves: MoveEvaluation[];
  /** Summary counts per player */
  summary: Record<PlayerColor, Record<MoveQuality, number>>;
  /** Whether analysis is still running */
  loading: boolean;
  /** Progress 0-1 */
  progress: number;
}

function classifyDrop(drop: number): MoveQuality {
  if (drop <= 0.02) return 'excellent';
  if (drop <= 0.05) return 'great';
  if (drop <= 0.10) return 'good';
  if (drop <= 0.15) return 'inaccuracy';
  if (drop <= 0.25) return 'mistake';
  return 'blunder';
}

const QUALITIES: MoveQuality[] = ['excellent', 'great', 'good', 'inaccuracy', 'mistake', 'blunder'];

export function useGameAnalysis(state: GameState): GameAnalysis | null {
  const [analysis, setAnalysis] = useState<GameAnalysis | null>(null);
  const runIdRef = useRef(0);

  const isFinished = state.phase === 'finished';
  const is7x7 = state.boardSize === 7;
  const is2Player = state.players.length === 2;
  const canAnalyze = isFinished && is7x7 && is2Player;

  useEffect(() => {
    if (!canAnalyze) {
      setAnalysis(null);
      return;
    }

    const runId = ++runIdRef.current;
    const boards = state.boardHistory;
    const moveLog = state.moveLog;
    const players = state.players;
    const player1 = players[0];
    const player2 = players[1];

    async function run() {
      const { predict } = await import('@/lib/ai/neural');

      const values: number[] = [];
      const totalPositions = boards.length;

      // Evaluate each board position
      for (let i = 0; i < totalPositions; i++) {
        if (runIdRef.current !== runId) return;

        const board = boards[i];
        // Determine whose turn it is at this position
        // Position 0 = start, position i = after move i-1
        // Moves alternate between players starting with moveLog[0].player
        const currentPlayer = i === 0 ? player1 : (moveLog[i - 1]?.player === player1 ? player2 : player1);

        const { value } = await predict(board, currentPlayer, currentPlayer === player1 ? player2 : player1, players);

        // Normalize to player 1's perspective
        const v1 = currentPlayer === player1 ? value : -value;
        values.push(v1);

        if (runIdRef.current !== runId) return;

        setAnalysis(prev => ({
          values: [...values],
          moves: prev?.moves ?? [],
          summary: prev?.summary ?? createEmptySummary(players),
          loading: true,
          progress: (i + 1) / totalPositions,
        }));
      }

      // Compute move evaluations
      const moves: MoveEvaluation[] = [];
      for (let i = 0; i < moveLog.length; i++) {
        const player = moveLog[i].player;
        const valueBefore = values[i] ?? 0;
        const valueAfter = values[i + 1] ?? 0;

        // Value drop from the moving player's perspective
        // If player1 moved: drop = valueBefore - valueAfter (positive means player1 lost value)
        // If player2 moved: drop = valueAfter - valueBefore (since values are from p1 perspective, p2 wants value to decrease)
        const drop = player === player1
          ? Math.max(0, valueBefore - valueAfter)
          : Math.max(0, valueAfter - valueBefore);

        moves.push({
          player,
          valueBefore,
          valueAfter,
          valueDrop: drop,
          quality: classifyDrop(drop),
        });
      }

      // Build summary
      const summary = createEmptySummary(players);
      for (const move of moves) {
        summary[move.player][move.quality]++;
      }

      if (runIdRef.current !== runId) return;

      setAnalysis({
        values,
        moves,
        summary,
        loading: false,
        progress: 1,
      });
    }

    run();

    return () => { runIdRef.current++; };
  }, [canAnalyze, state.boardHistory, state.moveLog, state.players]);

  return analysis;
}

function createEmptySummary(players: PlayerColor[]): Record<PlayerColor, Record<MoveQuality, number>> {
  const summary = {} as Record<PlayerColor, Record<MoveQuality, number>>;
  for (const p of players) {
    summary[p] = {} as Record<MoveQuality, number>;
    for (const q of QUALITIES) {
      summary[p][q] = 0;
    }
  }
  return summary;
}

export { QUALITIES };
