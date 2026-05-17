'use client';

import { useState, useEffect, useRef } from 'react';
import { Cell, GameState, PlayerColor } from '@/lib/types';

export type MoveQuality = 'good' | 'ok' | 'inaccuracy' | 'mistake' | 'blunder';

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
  if (drop <= 0.03) return 'good';
  if (drop <= 0.08) return 'ok';
  if (drop <= 0.20) return 'inaccuracy';
  if (drop <= 0.50) return 'mistake';
  return 'blunder';
}

const QUALITIES: MoveQuality[] = ['good', 'ok', 'inaccuracy', 'mistake', 'blunder'];

/** Evaluate a single board position via the server API. */
async function evaluatePosition(
  board: Cell[][],
  player: PlayerColor,
  players: PlayerColor[],
): Promise<number> {
  const res = await fetch('/api/ai/eval', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ board, player, players }),
  });
  if (!res.ok) throw new Error('Eval failed');
  const { value } = await res.json();
  return value;
}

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
      const values: number[] = [];
      const totalPositions = boards.length;

      for (let i = 0; i < totalPositions; i++) {
        if (runIdRef.current !== runId) return;

        const board = boards[i];
        // Position i = board before move i is played. Current player = who is about to move.
        // For the last position (after all moves), use the opponent of whoever moved last.
        const currentPlayer = i < moveLog.length
          ? moveLog[i].player
          : (moveLog.length > 0
            ? (moveLog[moveLog.length - 1].player === player1 ? player2 : player1)
            : player1);

        try {
          const value = await evaluatePosition(board, currentPlayer, players);
          // Normalize to player 1's perspective
          const v1 = currentPlayer === player1 ? value : -value;
          values.push(v1);
        } catch {
          values.push(0);
        }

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
