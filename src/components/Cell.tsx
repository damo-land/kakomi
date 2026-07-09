'use client';

import { useState } from 'react';
import { Pos, PlayerColor, WallSide, Phase, Cell as CellType, PLAYER_CONFIG } from '@/lib/types';
import { getWallEdges, WallEdgeInfo } from '@/utils/wall';

interface CellProps {
  pos: Pos;
  cell: CellType;
  board: CellType[][];
  phase: Phase;
  currentPlayer: PlayerColor;
  isSelected: boolean;
  isMovedTo: boolean;
  isLegalMove: boolean;
  legalWallSides: WallSide[];
  territoryOwner: PlayerColor | null;
  isLastMove: boolean;
  isNeutralLocked: boolean;
  isFinished: boolean;
  onCellClick: () => void;
  onWallClick: (side: WallSide) => void;
  impliedWallSide?: WallSide | null;
  onNeighborWallClick?: () => void;
  /** Cells travelled to reach this cell (Travel verb); unset = Pop entrance. */
  travelFrom?: { dx: number; dy: number } | null;
}

/** Flat stone: a circle in the seat colour. Travel in when it moved here, Pop
 *  when it was placed. The just-moved stone carries the move's paper full
 *  stop, which Settles in after the wall (A6). */
function Stone({
  color,
  isSelected,
  isClickable,
  isLastMove,
  travelFrom,
  onClick,
}: {
  color: PlayerColor;
  isSelected: boolean;
  isClickable: boolean;
  isLastMove: boolean;
  travelFrom?: { dx: number; dy: number } | null;
  onClick?: () => void;
}) {
  // Travel is frozen at mount: later prop changes must not replay it. The
  // offsets are per-cell (100% of a cell + the 0.25rem grid gap), so they must
  // ride a FULL-CELL layer — not the 68%-sized, clamped stone button, where a
  // percentage would resolve against the stone and start from the wrong origin.
  const [entrance] = useState(() =>
    travelFrom
      ? {
          animation: `stone-travel ${180 * (Math.abs(travelFrom.dx) + Math.abs(travelFrom.dy) || 1)}ms var(--ease-glide) both`,
          '--tx': `calc(${travelFrom.dx} * (100% + 0.25rem))`,
          '--ty': `calc(${travelFrom.dy} * (100% + 0.25rem))`,
        }
      : undefined
  );

  const stone = (
    <button
      onClick={isClickable ? onClick : undefined}
      aria-label={`${PLAYER_CONFIG[color].name} stone`}
      className={`relative rounded-full flex items-center justify-center
        ${entrance ? '' : 'animate-stone-pop'}
        ${PLAYER_CONFIG[color].stoneClass}
        ${isSelected ? 'scale-110' : ''}
        ${isClickable ? 'hover:scale-110 cursor-pointer' : 'cursor-default'}
        transition-transform duration-[120ms]`}
      style={{
        width: '68%',
        height: '68%',
        minWidth: 20,
        minHeight: 20,
        maxWidth: 52,
        maxHeight: 52,
      }}
    >
      {isLastMove && (
        <span
          aria-hidden
          className="animate-stop-settle bg-paper"
          style={{ width: '22%', height: '22%' }}
        />
      )}
    </button>
  );

  if (!entrance) return stone;

  // Full-cell layer carrying the Travel translate; the button rides along.
  return (
    <span
      className="stone-travel-anim absolute inset-0 flex items-center justify-center"
      style={entrance as React.CSSProperties}
    >
      {stone}
    </span>
  );
}

export function Cell({
  pos,
  cell,
  board,
  phase,
  currentPlayer,
  isSelected,
  isMovedTo,
  isLegalMove,
  legalWallSides,
  territoryOwner,
  isLastMove,
  isNeutralLocked,
  isFinished,
  onCellClick,
  onWallClick,
  impliedWallSide,
  onNeighborWallClick,
  travelFrom,
}: CellProps) {
  const { x, y } = pos;
  const walls = getWallEdges(board, x, y);

  const isClickable = (phase === 'placing' && !cell.stone) ||
    (phase === 'selecting' && cell.stone === currentPlayer) ||
    (phase === 'moving' && isLegalMove) ||
    (phase === 'moving' && cell.stone === currentPlayer);

  const showWallButtons = phase === 'walling' && isMovedTo && legalWallSides.length > 0;

  const wallBtnColor = PLAYER_CONFIG[currentPlayer].wallBtn;

  const wallColorClass = (info: WallEdgeInfo) => {
    if (info.owner && info.owner !== 'edge') {
      return PLAYER_CONFIG[info.owner].wallClass;
    }
    return '';
  };

  return (
    <div
      className={`relative aspect-square overflow-visible flex items-center justify-center
        border-[0.5px] border-hair transition-colors duration-[240ms]
        ${isSelected ? 'bg-wash' : 'bg-transparent'}
        ${isLegalMove && !isSelected ? 'cursor-pointer' : ''}
      `}
    >
      {/* Territory: a claimed cell fills with a tint of the owner's colour.
          Reads quiet while the game runs, fills the board at the end. */}
      {!cell.stone && territoryOwner && (
        <div
          aria-hidden
          className="absolute inset-0 animate-dot-pop pointer-events-none"
          style={{
            backgroundColor: PLAYER_CONFIG[territoryOwner].cssVar,
            opacity: isFinished ? 0.4 : 0.22,
            animationDelay: `${((x + y) % 7) * 20}ms`,
          }}
        />
      )}
      {/* Dead cells (locked, no owner): a flat grey wash, clearly not a seat colour */}
      {!cell.stone && !territoryOwner && isNeutralLocked && (
        <div
          aria-hidden
          className="absolute inset-0 pointer-events-none"
          style={{ backgroundColor: 'var(--faded)', opacity: isFinished ? 0.25 : 0.15 }}
        />
      )}

      {/* Placed walls: square-cornered bars that Draw along their length */}
      {/* Each edge sits centred in the 4px grid gap (offset 3.5px, 3px thick) so the
          copies drawn by both neighbouring cells coincide as a single thin bar;
          the 2px end extensions join collinear segments across the gap. */}
      {walls.top.owner && walls.top.owner !== 'edge' && (
        <div className={`absolute -top-[3.5px] -left-[2px] -right-[2px] h-[3px] ${wallColorClass(walls.top)} rounded-[1.5px] z-10 pointer-events-none animate-wall-draw origin-left`} />
      )}
      {walls.bottom.owner && walls.bottom.owner !== 'edge' && (
        <div className={`absolute -bottom-[3.5px] -left-[2px] -right-[2px] h-[3px] ${wallColorClass(walls.bottom)} rounded-[1.5px] z-10 pointer-events-none animate-wall-draw origin-left`} />
      )}
      {walls.left.owner && walls.left.owner !== 'edge' && (
        <div className={`absolute -top-[2px] -left-[3.5px] -bottom-[2px] w-[3px] ${wallColorClass(walls.left)} rounded-[1.5px] z-10 pointer-events-none animate-wall-draw-y origin-top`} />
      )}
      {walls.right.owner && walls.right.owner !== 'edge' && (
        <div className={`absolute -top-[2px] -right-[3.5px] -bottom-[2px] w-[3px] ${wallColorClass(walls.right)} rounded-[1.5px] z-10 pointer-events-none animate-wall-draw-y origin-top`} />
      )}

      {/* Legal move: a hollow faint dot (the empty mark) */}
      {isLegalMove && !cell.stone && phase === 'moving' && (
        <button
          onClick={onCellClick}
          aria-label={`Move to ${String.fromCharCode(65 + x)}${board.length - y}`}
          className="absolute inset-0 flex items-center justify-center cursor-pointer z-10 hover:bg-wash transition-colors"
        >
          <div className="w-[22%] h-[22%] rounded-full border-[1.5px] border-faint animate-dot-pop" />
        </button>
      )}

      {/* Clickable empty cell for placing */}
      {isClickable && !cell.stone && phase !== 'moving' && (
        <button
          onClick={onCellClick}
          aria-label={`Place at ${String.fromCharCode(65 + x)}${board.length - y}`}
          className="absolute inset-0 hover:bg-wash cursor-pointer transition-colors duration-[120ms] z-10"
        />
      )}

      {/* Stone */}
      {cell.stone && (
        <Stone
          key={cell.stone}
          color={cell.stone}
          isSelected={isSelected}
          isClickable={isClickable}
          isLastMove={isLastMove}
          travelFrom={travelFrom}
          onClick={onCellClick}
        />
      )}

      {/* Wall placement: affordance bars + diamond hit zones */}
      {showWallButtons && (
        <>
          {legalWallSides.includes('top') && (
            <div className={`absolute -top-[3.5px] left-[10%] right-[10%] h-[3px] ${wallBtnColor} rounded-[1.5px] z-10 pointer-events-none opacity-70`} />
          )}
          {legalWallSides.includes('bottom') && (
            <div className={`absolute -bottom-[3.5px] left-[10%] right-[10%] h-[3px] ${wallBtnColor} rounded-[1.5px] z-10 pointer-events-none opacity-70`} />
          )}
          {legalWallSides.includes('left') && (
            <div className={`absolute -left-[3.5px] top-[10%] bottom-[10%] w-[3px] ${wallBtnColor} rounded-[1.5px] z-10 pointer-events-none opacity-70`} />
          )}
          {legalWallSides.includes('right') && (
            <div className={`absolute -right-[3.5px] top-[10%] bottom-[10%] w-[3px] ${wallBtnColor} rounded-[1.5px] z-10 pointer-events-none opacity-70`} />
          )}

          {/* Diamond hit zones — each covers from cell center outward, 45° corner cuts prevent overlap */}
          {legalWallSides.includes('top') && (
            <button
              onClick={() => onWallClick('top')}
              className="absolute cursor-pointer z-20 bg-transparent border-0 p-0"
              style={{ top: '-50%', bottom: '50%', left: 0, right: 0, clipPath: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)' }}
              title="Place a wall above"
            />
          )}
          {legalWallSides.includes('bottom') && (
            <button
              onClick={() => onWallClick('bottom')}
              className="absolute cursor-pointer z-20 bg-transparent border-0 p-0"
              style={{ top: '50%', bottom: '-50%', left: 0, right: 0, clipPath: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)' }}
              title="Place a wall below"
            />
          )}
          {legalWallSides.includes('left') && (
            <button
              onClick={() => onWallClick('left')}
              className="absolute cursor-pointer z-20 bg-transparent border-0 p-0"
              style={{ top: 0, bottom: 0, left: '-50%', right: '50%', clipPath: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)' }}
              title="Place a wall on the left"
            />
          )}
          {legalWallSides.includes('right') && (
            <button
              onClick={() => onWallClick('right')}
              className="absolute cursor-pointer z-20 bg-transparent border-0 p-0"
              style={{ top: 0, bottom: 0, left: '50%', right: '-50%', clipPath: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)' }}
              title="Place a wall on the right"
            />
          )}
        </>
      )}

      {/* Neighbor tap zone — invisible full-cell overlay on cells adjacent to movedTo */}
      {impliedWallSide && onNeighborWallClick && (
        <button
          onClick={onNeighborWallClick}
          className="absolute inset-0 cursor-pointer z-10 bg-transparent border-0 p-0"
          title={`Place a wall ${impliedWallSide === 'top' ? 'above' : impliedWallSide === 'bottom' ? 'below' : `on the ${impliedWallSide}`}`}
        />
      )}
    </div>
  );
}
