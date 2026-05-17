'use client';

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
}: CellProps) {
  const { x, y } = pos;
  const walls = getWallEdges(board, x, y);

  const isClickable = (phase === 'placing' && !cell.stone) ||
    (phase === 'selecting' && cell.stone === currentPlayer) ||
    (phase === 'moving' && isLegalMove) ||
    (phase === 'moving' && cell.stone === currentPlayer);

  const territoryStyle = territoryOwner
    ? { backgroundColor: `${PLAYER_CONFIG[territoryOwner].rgba} ${isFinished ? '0.25)' : '0.12)'}` }
    : isNeutralLocked
      ? { backgroundColor: 'rgba(63, 63, 70, 0.7)' }
      : undefined;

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
      className={`relative aspect-square overflow-visible flex items-center justify-center transition-colors duration-[420ms] rounded sm:rounded-lg border border-ink-rule
        ${isSelected ? 'bg-surface-overlay' : 'bg-surface-board'}
        ${isLegalMove && !isSelected ? 'cursor-pointer' : ''}
      `}
      style={territoryStyle}
    >
      {/* Last move indicator — subtle accent-dim border */}
      {isLastMove && !isSelected && (
        <div className="absolute inset-[6px] border border-accent-dim rounded-sm opacity-60 pointer-events-none z-[1]" />
      )}

      {/* Placed wall overlays */}
      {walls.top.owner && walls.top.owner !== 'edge' && (
        <div className={`absolute -top-[2px] left-1.5 right-1.5 h-[5px] ${wallColorClass(walls.top)} rounded-sm z-10 pointer-events-none animate-wall-set origin-left`} />
      )}
      {walls.bottom.owner && walls.bottom.owner !== 'edge' && (
        <div className={`absolute -bottom-[2px] left-1.5 right-1.5 h-[5px] ${wallColorClass(walls.bottom)} rounded-sm z-10 pointer-events-none animate-wall-set origin-left`} />
      )}
      {walls.left.owner && walls.left.owner !== 'edge' && (
        <div className={`absolute top-1.5 -left-[2px] bottom-1.5 w-[5px] ${wallColorClass(walls.left)} rounded-sm z-10 pointer-events-none animate-wall-set origin-top`} style={{transformOrigin: 'top'}} />
      )}
      {walls.right.owner && walls.right.owner !== 'edge' && (
        <div className={`absolute top-1.5 -right-[2px] bottom-1.5 w-[5px] ${wallColorClass(walls.right)} rounded-sm z-10 pointer-events-none animate-wall-set origin-top`} style={{transformOrigin: 'top'}} />
      )}

      {/* Legal move indicator */}
      {isLegalMove && !cell.stone && phase === 'moving' && (
        <button
          onClick={onCellClick}
          className="absolute inset-0 flex items-center justify-center cursor-pointer z-10 hover:bg-surface-overlay rounded-lg transition-colors"
        >
          <div className={`w-3 h-3 rounded-full ${PLAYER_CONFIG[currentPlayer].dotBg}`} />
        </button>
      )}

      {/* Stay in place indicator */}
      {isLegalMove && cell.stone && phase === 'moving' && isSelected && (
        <div className="absolute inset-0 z-5 pointer-events-none" />
      )}

      {/* Clickable empty cell for placing or moving */}
      {isClickable && !cell.stone && phase !== 'moving' && (
        <button
          onClick={onCellClick}
          className="absolute inset-0 hover:bg-surface-overlay cursor-pointer transition-all duration-[120ms] z-10 rounded-lg"
        />
      )}

      {/* Stone */}
      {cell.stone && (
        <button
          onClick={isClickable ? onCellClick : undefined}
          className={`rounded-full transition-all duration-[240ms] flex items-center justify-center animate-stone-pop
            ${PLAYER_CONFIG[cell.stone].stoneClass}
            ${isSelected ? 'scale-110 ring-2 ring-accent/70' : ''}
            ${isClickable ? 'hover:scale-110 cursor-pointer hover:brightness-110' : 'cursor-default'}
          `}
          style={{
            width: '65%',
            height: '65%',
            minWidth: 20, minHeight: 20, maxWidth: 52, maxHeight: 52,
            boxShadow: '0 1px 0 rgba(0,0,0,0.4), 0 4px 10px rgba(0,0,0,0.5), inset 0 -2px 3px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.06)',
          }}
        />
      )}

      {/* Wall placement: visual bars (pointer-events-none) + diamond hit zones */}
      {showWallButtons && (
        <>
          {/* Visual bars at cell edges */}
          {legalWallSides.includes('top') && (
            <div className={`absolute -top-[2px] left-[10%] right-[10%] h-[5px] ${wallBtnColor} rounded-full z-10 pointer-events-none animate-pulse opacity-80`} />
          )}
          {legalWallSides.includes('bottom') && (
            <div className={`absolute -bottom-[2px] left-[10%] right-[10%] h-[5px] ${wallBtnColor} rounded-full z-10 pointer-events-none animate-pulse opacity-80`} />
          )}
          {legalWallSides.includes('left') && (
            <div className={`absolute -left-[2px] top-[10%] bottom-[10%] w-[5px] ${wallBtnColor} rounded-full z-10 pointer-events-none animate-pulse opacity-80`} />
          )}
          {legalWallSides.includes('right') && (
            <div className={`absolute -right-[2px] top-[10%] bottom-[10%] w-[5px] ${wallBtnColor} rounded-full z-10 pointer-events-none animate-pulse opacity-80`} />
          )}

          {/* Diamond hit zones — each covers from cell center outward, 45° corner cuts prevent overlap */}
          {legalWallSides.includes('top') && (
            <button
              onClick={() => onWallClick('top')}
              className="absolute cursor-pointer z-20 bg-transparent border-0 p-0"
              style={{ top: '-50%', bottom: '50%', left: 0, right: 0, clipPath: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)' }}
              title="Place wall on top"
            />
          )}
          {legalWallSides.includes('bottom') && (
            <button
              onClick={() => onWallClick('bottom')}
              className="absolute cursor-pointer z-20 bg-transparent border-0 p-0"
              style={{ top: '50%', bottom: '-50%', left: 0, right: 0, clipPath: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)' }}
              title="Place wall on bottom"
            />
          )}
          {legalWallSides.includes('left') && (
            <button
              onClick={() => onWallClick('left')}
              className="absolute cursor-pointer z-20 bg-transparent border-0 p-0"
              style={{ top: 0, bottom: 0, left: '-50%', right: '50%', clipPath: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)' }}
              title="Place wall on left"
            />
          )}
          {legalWallSides.includes('right') && (
            <button
              onClick={() => onWallClick('right')}
              className="absolute cursor-pointer z-20 bg-transparent border-0 p-0"
              style={{ top: 0, bottom: 0, left: '50%', right: '-50%', clipPath: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)' }}
              title="Place wall on right"
            />
          )}
        </>
      )}

      {/* Neighbor tap zone — invisible full-cell overlay on cells adjacent to movedTo */}
      {impliedWallSide && onNeighborWallClick && (
        <button
          onClick={onNeighborWallClick}
          className="absolute inset-0 cursor-pointer z-10 bg-transparent border-0 p-0"
          title={`Place wall on ${impliedWallSide}`}
        />
      )}
    </div>
  );
}
