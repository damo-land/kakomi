'use client';

import { PlayerColor } from '@/lib/types';
import { type GameAnalysis, type MoveQuality, QUALITIES } from '@/hooks/useGameAnalysis';
import { DotLoader } from './brand/DotLoader';

interface AnalysisPanelProps {
  analysis: GameAnalysis | null;
  players: PlayerColor[];
  playerNames: Record<PlayerColor, string>;
}

/** Tone-on-tone words for move quality: mint good, sun watch, coral bad. */
const QUALITY_TEXT: Record<MoveQuality, string> = {
  good: 'text-mint-deep',
  ok: 'text-faded',
  inaccuracy: 'text-sun-deep',
  mistake: 'text-coral',
  blunder: 'text-coral-deep',
};

export function AnalysisPanel({ analysis, players, playerNames }: AnalysisPanelProps) {
  if (!analysis) return null;

  const { values, summary, loading, progress, moves } = analysis;

  if (values.length < 2) {
    if (loading) {
      return (
        <div className="flex items-center gap-3 mt-5">
          <DotLoader label="Analysing" />
          <span className="type-label text-faded tabular-nums">
            Analysing, {Math.round(progress * 100)}%
          </span>
        </div>
      );
    }
    return null;
  }

  // Big swings against the mover are the emphasis dots (coral).
  const blunderIndexes: number[] = [];
  for (let i = 1; i < values.length; i++) {
    const prev = values[i - 1];
    const curr = values[i];
    const movePlayer = moves[i - 1]?.player ?? players[(i - 1) % players.length];
    const isP1Move = movePlayer === players[0];
    const drop = isP1Move ? Math.max(0, prev - curr) : Math.max(0, curr - prev);
    if (drop > 0.15) blunderIndexes.push(i);
  }

  return (
    <div className="flex flex-col mt-5">
      <p className="type-micro text-faded mb-2">Win chances · move by move</p>
      <WinChart values={values} emphasis={blunderIndexes} />
      <p className="type-label text-faded mt-2">
        High is {playerNames[players[0]]}, low is {playerNames[players[1]]}; coral dots are the costly moves.
        {loading && <span className="tabular-nums"> Analysing, {Math.round(progress * 100)}%.</span>}
      </p>

      {!loading && moves.length > 0 && (
        <div className="mt-4">
          <div className="grid grid-cols-3 py-1.5">
            <span className="type-micro text-faded">Move quality</span>
            {players.slice(0, 2).map(p => (
              <span key={p} className="type-micro text-faded text-right truncate">
                {playerNames[p]}
              </span>
            ))}
          </div>
          {QUALITIES.map(quality => (
            <div key={quality} className="grid grid-cols-3 py-1.5 border-t border-hair">
              <span className={`type-label ${QUALITY_TEXT[quality]}`}>{quality}</span>
              {players.slice(0, 2).map(p => (
                <span key={p} className="type-label tabular-nums text-ink text-right">
                  {summary[p]?.[quality] ?? 0}
                </span>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * The win-chances line (A5): one path across the game, high is Prime Blue's
 * board, low is Ink's. Fills tint each side of the midline; coral dots mark
 * the costly moves. Same shape as the original chart, recoloured to Full Stop.
 */
function WinChart({ values, emphasis }: { values: number[]; emphasis: number[] }) {
  const width = 320;
  const height = 112;
  const padX = 8;
  const padY = 12;
  const chartW = width - 2 * padX;
  const chartH = height - 2 * padY;
  const turns = values.length - 1;

  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  const xScale = (t: number) => padX + (t / turns) * chartW;
  // +1 (Blue's board) at the top, -1 (Ink's board) at the bottom.
  const yScale = (v: number) => padY + ((1 - v) / 2) * chartH;
  const midY = yScale(0);

  const linePath = values
    .map((v, t) => `${t === 0 ? 'M' : 'L'}${xScale(t)},${yScale(clamp(v))}`)
    .join(' ');

  // Blue advantage: area between the line and the midline, above it only.
  const fillPathBlue =
    values.map((v, t) => `${t === 0 ? 'M' : 'L'}${xScale(t)},${yScale(Math.max(0, clamp(v)))}`).join(' ') +
    ` L${xScale(turns)},${midY} L${xScale(0)},${midY} Z`;
  // Ink advantage: the mirror below the midline.
  const fillPathInk =
    values.map((v, t) => `${t === 0 ? 'M' : 'L'}${xScale(t)},${yScale(Math.min(0, clamp(v)))}`).join(' ') +
    ` L${xScale(turns)},${midY} L${xScale(0)},${midY} Z`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full" aria-hidden>
      {/* Side tints: strong enough that each side reads in its seat colour */}
      <path d={fillPathBlue} fill="var(--blue)" fillOpacity={0.28} />
      <path d={fillPathInk} fill="var(--ink)" fillOpacity={0.18} />

      {/* Midline + quarter reference lines */}
      <line
        x1={padX} y1={midY} x2={width - padX} y2={midY}
        stroke="var(--hair)" strokeWidth={1} strokeDasharray="4,3"
      />
      {[0.5, -0.5].map(v => (
        <line
          key={v}
          x1={padX} y1={yScale(v)} x2={width - padX} y2={yScale(v)}
          stroke="var(--hair)" strokeWidth={0.5} strokeOpacity={0.5}
        />
      ))}

      {/* The line */}
      <path
        d={linePath}
        fill="none"
        stroke="var(--faded)"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Costly moves */}
      {emphasis.map(i => (
        <circle key={i} cx={xScale(i)} cy={yScale(clamp(values[i]))} r={2.5} fill="var(--coral)" />
      ))}
    </svg>
  );
}
