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

/** The move record: hairline rows, tabular numbers, no container card. */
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
      rounds.push({ [entry.player]: entry });
    } else {
      lastRound[entry.player] = entry;
    }
  }

  if (moveLog.length === 0) return null;

  return (
    <div className="flex flex-col w-full">
      <span className="type-micro text-faded mb-2">Moves</span>

      {/* Column headers */}
      <div className="grid gap-1 mb-1" style={{ gridTemplateColumns: `24px repeat(${players.length}, 1fr)` }}>
        <span aria-hidden />
        {players.map(p => (
          <span key={p} className="type-micro text-faded truncate">
            {playerNames?.[p] ?? PLAYER_CONFIG[p].displayName}
          </span>
        ))}
      </div>

      {/* Scrollable moves */}
      <div ref={scrollRef} className="max-h-48 overflow-y-auto scrollbar-subtle">
        {rounds.map((round, ri) => (
          <div
            key={ri}
            className="grid gap-1 py-1.5 border-t border-hair"
            style={{ gridTemplateColumns: `24px repeat(${players.length}, 1fr)` }}
          >
            <span className="type-label text-faded tabular-nums">{ri + 1}</span>
            {players.map(p => {
              const entry = round[p];
              if (!entry) return <span key={p} className="type-label text-faint">·</span>;

              const from = posToLabel(entry.from.x, entry.from.y, boardSize);
              const to = posToLabel(entry.to.x, entry.to.y, boardSize);
              const moved = entry.from.x !== entry.to.x || entry.from.y !== entry.to.y;
              const wall = wallLabel(entry.wall.side) + posToLabel(entry.wall.pos.x, entry.wall.pos.y, boardSize);

              return (
                <span key={p} className="type-label text-ink tabular-nums whitespace-nowrap">
                  <span className={`inline-block w-2 h-2 rounded-full ${PLAYER_CONFIG[p].stoneClass} mr-1.5 align-middle`} />
                  {moved ? `${from} → ${to}` : from}
                  <span className="text-faded ml-1.5">{wall}</span>
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
