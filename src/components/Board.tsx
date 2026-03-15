'use client';

import React from 'react';
import { Pos, posKey, WallAction, WallSide, PLAYER_CONFIG } from '@/lib/types';
import { Cell } from './Cell';
import { GameState, PlayerColor } from '@/lib/types';

interface BoardProps {
  state: GameState;
  onCellClick: (pos: Pos) => void;
  onWallClick: (wall: WallAction) => void;
}

function BoardInner({ state, onCellClick, onWallClick }: BoardProps) {
  const { board, boardSize, players, phase, currentPlayer, selectedPiece, movedTo, legalMoves, legalWalls, territories, neutralLocked } = state;

  const COL_LABELS = Array.from({ length: boardSize }, (_, i) => String.fromCharCode(65 + i));
  const ROW_LABELS = Array.from({ length: boardSize }, (_, i) => String(boardSize - i));

  const legalMoveKeys = new Set(legalMoves.map(posKey));
  const legalWallMap = new Map<string, WallSide[]>();
  for (const w of legalWalls) {
    const key = posKey(w.pos);
    if (!legalWallMap.has(key)) legalWallMap.set(key, []);
    legalWallMap.get(key)!.push(w.side);
  }

  const isFinished = phase === 'finished';

  const labelClass = 'text-xs text-zinc-500 font-mono select-none flex items-center justify-center';

  const ringColor = !isFinished
    ? PLAYER_CONFIG[currentPlayer].ringRgba
    : 'transparent';

  return (
    <div className="board-container flex flex-col items-center w-[min(600px,calc(100dvh-280px))] max-w-[calc(100dvw-32px)]">
      <div
        className={`relative w-full p-5 sm:p-7 rounded-2xl shadow-2xl transition-all duration-500 bg-zinc-900 border border-zinc-700/50 ${
          !isFinished ? 'animate-ring-pulse' : ''
        }`}
        style={{
          '--ring-color': ringColor,
        } as React.CSSProperties}
      >
        <div className="grid gap-1" style={{
          gridTemplateColumns: `auto repeat(${boardSize}, 1fr) auto`,
          gridTemplateRows: `auto repeat(${boardSize}, 1fr) auto`,
        }}>
          {/* Top-left corner */}
          <div />
          {/* Top column labels */}
          {COL_LABELS.map((label, i) => (
            <div key={`tc-${i}`} className={labelClass}>{label}</div>
          ))}
          {/* Top-right corner */}
          <div />

          {/* Board rows with labels on both sides */}
          {Array.from({ length: boardSize }, (_, y) => (
            <React.Fragment key={`row-${y}`}>
              {/* Left row label */}
              <div className={labelClass}>{ROW_LABELS[y]}</div>

              {/* Cells */}
              {Array.from({ length: boardSize }, (_, x) => {
                const pos = { x, y };
                const cell = board[y][x];
                const key = posKey(pos);
                const isSelected = selectedPiece && selectedPiece.x === x && selectedPiece.y === y;
                const isMovedTo = movedTo && movedTo.x === x && movedTo.y === y;
                const isLegalMove = legalMoveKeys.has(key);
                const wallSides = legalWallMap.get(key) || [];

                // Determine territory owner for this cell
                let territoryOwner: PlayerColor | null = null;
                for (const p of players) {
                  if (territories[p]?.has(key)) {
                    territoryOwner = p;
                    break;
                  }
                }

                const isNeutralLocked = neutralLocked.has(key);

                return (
                  <Cell
                    key={key}
                    pos={pos}
                    cell={cell}
                    board={board}
                    phase={phase}
                    currentPlayer={currentPlayer}
                    isSelected={!!isSelected}
                    isMovedTo={!!isMovedTo}
                    isLegalMove={isLegalMove}
                    legalWallSides={wallSides}
                    territoryOwner={territoryOwner}
                    isNeutralLocked={isNeutralLocked}
                    isFinished={isFinished}
                    onCellClick={() => onCellClick(pos)}
                    onWallClick={(side) => onWallClick({ pos, side })}
                  />
                );
              })}

              {/* Right row label */}
              <div className={labelClass}>{ROW_LABELS[y]}</div>
            </React.Fragment>
          ))}

          {/* Bottom-left corner */}
          <div />
          {/* Bottom column labels */}
          {COL_LABELS.map((label, i) => (
            <div key={`bc-${i}`} className={labelClass}>{label}</div>
          ))}
          {/* Bottom-right corner */}
          <div />
        </div>
      </div>
    </div>
  );
}

export const Board = React.memo(BoardInner);
