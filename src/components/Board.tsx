'use client';

import React from 'react';
import { Pos, posKey, WallAction, WallSide } from '@/lib/types';
import { Cell } from './Cell';
import { GameState, PlayerColor } from '@/lib/types';

interface BoardProps {
  state: GameState;
  onCellClick: (pos: Pos) => void;
  onWallClick: (wall: WallAction) => void;
}

/** The board is a hairline grid on paper (A4): no container card, no shadow,
 *  no glow. The turn is announced by the headline, not a pulsing ring. */
function BoardInner({ state, onCellClick, onWallClick }: BoardProps) {
  const { board, boardSize, players, phase, currentPlayer, selectedPiece, movedTo, legalMoves, legalWalls, territories, neutralLocked } = state;

  const COL_LABELS = Array.from({ length: boardSize }, (_, i) => String.fromCharCode(65 + i));
  const ROW_LABELS = Array.from({ length: boardSize }, (_, i) => String(boardSize - i));

  // The most recent committed move: its stone carries the paper full stop.
  const lastMove = state.moveLog.length > 0 ? state.moveLog[state.moveLog.length - 1] : null;
  const lastMoveKey = lastMove ? posKey(lastMove.to) : null;

  // Travel (A6): the moved stone slides from its origin cell. Mid-turn the
  // origin is the selected piece; once committed it comes from the move log.
  const travelDeltas = new Map<string, { dx: number; dy: number }>();
  if (phase === 'walling' && movedTo && selectedPiece &&
      (movedTo.x !== selectedPiece.x || movedTo.y !== selectedPiece.y)) {
    travelDeltas.set(posKey(movedTo), {
      dx: selectedPiece.x - movedTo.x,
      dy: selectedPiece.y - movedTo.y,
    });
  } else if (lastMove && (lastMove.from.x !== lastMove.to.x || lastMove.from.y !== lastMove.to.y)) {
    travelDeltas.set(posKey(lastMove.to), {
      dx: lastMove.from.x - lastMove.to.x,
      dy: lastMove.from.y - lastMove.to.y,
    });
  }

  const legalMoveKeys = new Set(legalMoves.map(posKey));
  const legalWallMap = new Map<string, WallSide[]>();
  for (const w of legalWalls) {
    const key = posKey(w.pos);
    if (!legalWallMap.has(key)) legalWallMap.set(key, []);
    legalWallMap.get(key)!.push(w.side);
  }

  const isFinished = phase === 'finished';

  const labelClass = 'type-micro text-faded select-none flex items-center justify-center';

  return (
    <div className="board-container flex flex-col items-center w-full max-w-[calc(100dvh-160px)]">
      <div className="relative w-full aspect-square">
        <div className="grid gap-1 h-full" style={{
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

                // During walling phase, cardinal neighbors of movedTo get an invisible tap zone
                let impliedWallSide: WallSide | null = null;
                if (phase === 'walling' && movedTo) {
                  const movedToWallSides = legalWallMap.get(posKey(movedTo)) || [];
                  if (x === movedTo.x && y === movedTo.y - 1 && movedToWallSides.includes('top')) impliedWallSide = 'top';
                  else if (x === movedTo.x && y === movedTo.y + 1 && movedToWallSides.includes('bottom')) impliedWallSide = 'bottom';
                  else if (y === movedTo.y && x === movedTo.x - 1 && movedToWallSides.includes('left')) impliedWallSide = 'left';
                  else if (y === movedTo.y && x === movedTo.x + 1 && movedToWallSides.includes('right')) impliedWallSide = 'right';
                }
                const capturedMovedTo = movedTo;
                const capturedSide = impliedWallSide;
                const onNeighborWallClick = capturedMovedTo && capturedSide
                  ? () => onWallClick({ pos: capturedMovedTo, side: capturedSide })
                  : undefined;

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
                    isLastMove={key === lastMoveKey && isMovedTo !== true}
                    isFinished={isFinished}
                    onCellClick={() => onCellClick(pos)}
                    onWallClick={(side) => onWallClick({ pos, side })}
                    impliedWallSide={impliedWallSide}
                    onNeighborWallClick={onNeighborWallClick}
                    travelFrom={travelDeltas.get(key) ?? null}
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
