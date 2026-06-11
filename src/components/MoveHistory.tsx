'use client';

import { useRef, useEffect } from 'react';
import { PLAYER_CONFIG, type MoveLogEntry, type PlayerColor } from '@/lib/types';

interface MoveHistoryProps {
  moveLog: MoveLogEntry[];
  players: PlayerColor[];
  boardSize: number;
  playerNames?: Partial<Record<PlayerColor, string>>;
}

function posToLabel(x: number, y: number, boardSize: number): string {
  const col = String.fromCharCode(65 + x);
  const row = String(boardSize - y);
  return `${col}${row}`;
}

function wallLabel(side: string): string {
  switch (side) {
    case 'top': return '↑';
    case 'bottom': return '↓';
    case 'left': return '←';
    case 'right': return '→';
    default: return side;
  }
}

export function MoveHistory({ moveLog, players, boardSize, playerNames }: MoveHistoryProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom on new moves
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [moveLog.length]);

  // Group moves into rounds — one entry per player per round
  const rounds: Array<Partial<Record<PlayerColor, MoveLogEntry>>> = [];
  for (const entry of moveLog) {
    const lastRound = rounds[rounds.length - 1];
    if (!lastRound || lastRound[entry.player] !== undefined) {
      // Start new round
      rounds.push({ [entry.player]: entry });
    } else {
      lastRound[entry.player] = entry;
    }
  }

  if (moveLog.length === 0) {
    return (
      <div className="bg-surface-raised rounded-xl border border-ink-rule p-4">
        <span className="font-mono text-[11px] tracking-[0.14em] uppercase text-ink-3">Move history</span>
        <p className="text-sm text-ink-4 mt-2">No moves yet.</p>
      </div>
    );
  }

  return (
    <div className="bg-surface-raised rounded-xl border border-ink-rule p-4 flex flex-col">
      <span className="font-mono text-[11px] tracking-[0.14em] uppercase text-ink-3 mb-3">Move history</span>

      {/* Column headers */}
      <div className="grid gap-1 mb-1" style={{ gridTemplateColumns: `24px repeat(${players.length}, 1fr)` }}>
        <span className="font-mono text-[10px] text-ink-4">#</span>
        {players.map(p => (
          <span key={p} className={`font-mono text-[10px] tracking-[0.1em] uppercase ${PLAYER_CONFIG[p].text}`}>
            {playerNames?.[p] ?? PLAYER_CONFIG[p].displayName}
          </span>
        ))}
      </div>

      {/* Scrollable moves */}
      <div ref={scrollRef} className="max-h-48 overflow-y-auto scrollbar-subtle">
        {rounds.map((round, ri) => (
          <div
            key={ri}
            className="grid gap-1 py-1 border-t border-ink-rule/20"
            style={{ gridTemplateColumns: `24px repeat(${players.length}, 1fr)` }}
          >
            <span className="font-mono text-[11px] text-ink-4 tabular-nums">{ri + 1}</span>
            {players.map(p => {
              const entry = round[p];
              if (!entry) return <span key={p} className="text-ink-4 text-xs">—</span>;

              const from = posToLabel(entry.from.x, entry.from.y, boardSize);
              const to = posToLabel(entry.to.x, entry.to.y, boardSize);
              const moved = entry.from.x !== entry.to.x || entry.from.y !== entry.to.y;
              const wall = wallLabel(entry.wall.side) + posToLabel(entry.wall.pos.x, entry.wall.pos.y, boardSize);

              return (
                <span key={p} className="font-mono text-[11px] text-ink-2 tabular-nums">
                  <span className={`inline-block w-2 h-2 rounded-full ${PLAYER_CONFIG[p].stoneClass} mr-1 align-middle`} />
                  {moved ? `${from}→${to}` : from}
                  <span className="text-ink-4 ml-1">{wall}</span>
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
