'use client';

import React from 'react';
import { PlayerColor, PLAYER_CONFIG } from '@/lib/types';
import { type GameAnalysis, type MoveEvaluation, type MoveQuality, QUALITIES } from '@/hooks/useGameAnalysis';

interface AnalysisPanelProps {
  analysis: GameAnalysis | null;
  players: PlayerColor[];
  playerNames: Record<PlayerColor, string>;
}

const QUALITY_COLORS: Record<MoveQuality, string> = {
  good:      'bg-emerald-400',
  ok:        'bg-green-400',
  inaccuracy:'bg-amber-400',
  mistake:   'bg-orange-400',
  blunder:   'bg-red-400',
};

export function AnalysisPanel({ analysis, players, playerNames }: AnalysisPanelProps) {
  if (!analysis) return null;

  const { values, summary, loading, progress, moves } = analysis;

  return (
    <div className="flex flex-col gap-3">
      <WinChart values={values} moves={moves} players={players} playerNames={playerNames} loading={loading} progress={progress} />

      {!loading && moves.length > 0 && (
        <QualityTable summary={summary} players={players} playerNames={playerNames} />
      )}
    </div>
  );
}

function WinChart({ values, moves, players, playerNames, loading, progress }: {
  values: number[];
  moves: MoveEvaluation[];
  players: PlayerColor[];
  playerNames: Record<PlayerColor, string>;
  loading: boolean;
  progress: number;
}) {
  if (values.length < 2) {
    if (loading) {
      return (
        <div className="flex items-center gap-2 text-xs text-ink-3 py-3">
          <div className="w-full bg-surface-base rounded-full h-1.5 overflow-hidden">
            <div
              className="bg-accent h-full rounded-full transition-all duration-300"
              style={{ width: `${progress * 100}%` }}
            />
          </div>
          <span className="shrink-0 tabular-nums">{Math.round(progress * 100)}%</span>
        </div>
      );
    }
    return null;
  }

  const width = 320;
  const height = 120;
  const padX = 8;
  const padY = 12;
  const chartW = width - 2 * padX;
  const chartH = height - 2 * padY;
  const turns = values.length - 1;

  const xScale = (t: number) => padX + (t / turns) * chartW;
  const yScale = (v: number) => padY + ((1 - v) / 2) * chartH;

  const linePath = values.map((v, t) => {
    const x = xScale(t);
    const y = yScale(Math.max(-1, Math.min(1, v)));
    return `${t === 0 ? 'M' : 'L'}${x},${y}`;
  }).join(' ');

  const midY = yScale(0);
  const fillPath1 = values.map((v, t) => {
    const x = xScale(t);
    const y = yScale(Math.max(0, Math.min(1, v)));
    return `${t === 0 ? 'M' : 'L'}${x},${y}`;
  }).join(' ') + ` L${xScale(turns)},${midY} L${xScale(0)},${midY} Z`;

  const fillPath2 = values.map((v, t) => {
    const x = xScale(t);
    const y = yScale(Math.max(-1, Math.min(0, v)));
    return `${t === 0 ? 'M' : 'L'}${x},${y}`;
  }).join(' ') + ` L${xScale(turns)},${midY} L${xScale(0)},${midY} Z`;

  const p1Config = PLAYER_CONFIG[players[0]];
  const p2Config = PLAYER_CONFIG[players[1]];

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full">
        <path d={fillPath1} fill={`${p1Config.rgba} 0.15)`} />
        <path d={fillPath2} fill={`${p2Config.rgba} 0.15)`} />

        <line
          x1={padX} y1={midY} x2={width - padX} y2={midY}
          stroke="rgba(255,255,255,0.12)"
          strokeWidth={0.5}
          strokeDasharray="4,3"
        />

        {[0.5, -0.5].map(v => (
          <line
            key={v}
            x1={padX} y1={yScale(v)} x2={width - padX} y2={yScale(v)}
            stroke="rgba(255,255,255,0.05)"
            strokeWidth={0.5}
          />
        ))}

        <path
          d={linePath}
          fill="none"
          stroke="rgba(255,255,255,0.7)"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {renderDots(values, moves, players)}

        <text x={padX + 2} y={padY + 8} fontSize={9} fill={`${p1Config.rgba} 0.5)`}>{playerNames[players[0]]}</text>
        <text x={padX + 2} y={height - padY - 3} fontSize={9} fill={`${p2Config.rgba} 0.5)`}>{playerNames[players[1]]}</text>
      </svg>

      {loading && (
        <div className="absolute bottom-1 right-2 text-[10px] text-ink-4 tabular-nums">
          Analysing... {Math.round(progress * 100)}%
        </div>
      )}
    </div>
  );
}

function renderDots(values: number[], moves: MoveEvaluation[], players: PlayerColor[]) {
  if (values.length < 3) return null;

  const width = 320;
  const padX = 8;
  const padY = 12;
  const chartW = width - 2 * padX;
  const chartH = 120 - 2 * padY;
  const turns = values.length - 1;
  const xScale = (t: number) => padX + (t / turns) * chartW;
  const yScale = (v: number) => padY + ((1 - v) / 2) * chartH;

  const dots: React.ReactNode[] = [];

  for (let i = 1; i < values.length; i++) {
    const prev = values[i - 1];
    const curr = values[i];
    const movePlayer = moves[i - 1]?.player ?? players[(i - 1) % players.length];
    const isP1Move = movePlayer === players[0];
    const drop = isP1Move ? Math.max(0, prev - curr) : Math.max(0, curr - prev);

    if (drop > 0.15) {
      const config = PLAYER_CONFIG[movePlayer];
      dots.push(
        <circle
          key={i}
          cx={xScale(i)}
          cy={yScale(curr)}
          r={drop > 0.25 ? 3 : 2}
          fill={`${config.rgba} 0.9)`}
          stroke="rgba(0,0,0,0.3)"
          strokeWidth={0.5}
        />
      );
    }
  }

  return dots;
}

function QualityTable({ summary, players, playerNames }: {
  summary: Record<PlayerColor, Record<MoveQuality, number>>;
  players: PlayerColor[];
  playerNames: Record<PlayerColor, string>;
}) {
  return (
    <div className="rounded-xl border border-ink-rule overflow-hidden">
      {/* Header */}
      <div className="grid grid-cols-3 gap-px bg-ink-rule">
        <div className="bg-surface-raised px-3 py-2 text-[11px] font-mono uppercase tracking-wider text-ink-3">
          Type
        </div>
        {players.map(p => {
          const config = PLAYER_CONFIG[p];
          return (
            <div key={p} className="bg-surface-raised px-3 py-2 text-center">
              <span className={`text-[11px] font-mono uppercase tracking-wider ${config.text}`}>
                {playerNames[p]}
              </span>
            </div>
          );
        })}
      </div>

      {/* Rows */}
      {QUALITIES.map(quality => (
        <div key={quality} className="grid grid-cols-3 gap-px bg-ink-rule">
          <div className="bg-surface-base/50 px-3 py-1.5 flex items-center gap-2">
            <span className={`shrink-0 w-2 h-2 rounded-full ${QUALITY_COLORS[quality]}`} />
            <span className="text-sm text-ink-2 capitalize">{quality}</span>
          </div>
          {players.map(p => {
            const count = summary[p]?.[quality] ?? 0;
            return (
              <div key={p} className="bg-surface-base/50 px-3 py-1.5 text-sm tabular-nums text-ink-2 text-center">
                {count}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
