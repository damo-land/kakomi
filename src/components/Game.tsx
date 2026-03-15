'use client';

import { useState, useCallback, useEffect, useSyncExternalStore } from 'react';
import { useGameStore } from '@/store/gameStore';
import { useTimer } from '@/hooks/useTimer';
import { useAI } from '@/hooks/useAI';
import { Board } from './Board';
import { PlayerBar } from './PlayerBar';
import { ControlBar } from './ControlBar';
import { RulesPanel } from './RulesPanel';
import { TimerBar } from './TimerBar';
import { LowTimeGlow } from './LowTimeGlow';
import { NewGameDialog } from './NewGameDialog';
import { GameOverPanel } from './GameOverPanel';
import { Pos, WallAction, Handicap, PlayerColor, AIDifficulty } from '@/lib/types';

const mqSubscribe = (cb: () => void) => {
  const mq = window.matchMedia('(min-width: 768px)');
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};
const mqSnapshot = () => window.matchMedia('(min-width: 768px)').matches;
const mqServerSnapshot = () => false;

export function Game() {
  const { state, placeStone, selectPiece, moveTo, buildWall, deselect, undo, redo, tickTimer, timeout, newGame, aiMove, aiPlace } = useGameStore();
  const [rulesOpen, setRulesOpen] = useState(false);
  const [newGameOpen, setNewGameOpen] = useState(false);
  const isWide = useSyncExternalStore(mqSubscribe, mqSnapshot, mqServerSnapshot);

  const overlayOpen = rulesOpen || newGameOpen;
  const isFinished = state.phase === 'finished';

  const isAITurn = state.aiPlayers.includes(state.currentPlayer);
  const timerPaused = rulesOpen || newGameOpen || isAITurn;

  useTimer(state.phase, state.turnTimeRemaining, state.turnTimeLimit, tickTimer, timeout, timerPaused);

  const handleAIMove = useCallback((action: import('@/lib/types').PlayerAction | null) => {
    if (action) aiMove(action);
  }, [aiMove]);

  const handleAIPlace = useCallback((pos: Pos | null) => {
    if (pos) aiPlace(pos);
  }, [aiPlace]);

  const { isAIThinking } = useAI({
    state,
    aiPlayers: state.aiPlayers,
    aiDifficulty: state.aiDifficulty,
    onAIMove: handleAIMove,
    onAIPlace: handleAIPlace,
  });

  const handleCellClick = useCallback((pos: Pos) => {
    if (isAITurn) return;
    switch (state.phase) {
      case 'placing':
        placeStone(pos);
        break;
      case 'selecting':
        selectPiece(pos);
        break;
      case 'moving': {
        const clickedStone = state.board[pos.y][pos.x].stone;
        if (clickedStone === state.currentPlayer && !(state.selectedPiece && state.selectedPiece.x === pos.x && state.selectedPiece.y === pos.y)) {
          deselect();
          setTimeout(() => selectPiece(pos), 0);
          return;
        }
        moveTo(pos);
        break;
      }
    }
  }, [state.phase, state.board, state.currentPlayer, state.selectedPiece, isAITurn, placeStone, selectPiece, moveTo, deselect]);

  const handleWallClick = useCallback((wall: WallAction) => {
    if (isAITurn) return;
    if (state.phase === 'walling') {
      buildWall(wall);
    }
  }, [state.phase, isAITurn, buildWall]);

  const handleNewGame = useCallback(() => {
    setNewGameOpen(true);
  }, []);

  const handleStartGame = useCallback((timeLimit: number, boardSize: number, playerCount: number, handicap: Handicap | null, aiPlayers: PlayerColor[], aiDifficulty: AIDifficulty) => {
    newGame(timeLimit, boardSize, playerCount, handicap, aiPlayers, aiDifficulty);
  }, [newGame]);

  const showSideBySide = isFinished && isWide;

  return (
    <div className="flex flex-col items-center min-h-dvh min-w-0 bg-zinc-800 transition-colors p-4 pb-12">
      <TimerBar
        turnTimeRemaining={state.turnTimeRemaining}
        turnTimeLimit={state.turnTimeLimit}
        currentPlayer={state.currentPlayer}
        phase={state.phase}
      />

      <div className={`flex ${showSideBySide ? 'flex-row items-start gap-6' : 'flex-col items-center gap-4'} mt-4 ${
        overlayOpen ? 'blur-sm pointer-events-none' : ''
      }`}>
        <div className="flex flex-col items-center gap-3">
          <PlayerBar state={state} isAIThinking={isAIThinking} />
          <Board state={state} onCellClick={handleCellClick} onWallClick={handleWallClick} />
          {!isFinished && (
            <ControlBar
              onUndo={undo}
              onRedo={redo}
              onNewGame={handleNewGame}
              onRules={() => setRulesOpen(true)}
              canUndo={state.history.length > 0}
              canRedo={state.future.length > 0}
            />
          )}
        </div>

        {isFinished && (
          <GameOverPanel state={state} onPlayAgain={handleNewGame} />
        )}
      </div>

      {/* Overlays */}
      <RulesPanel open={rulesOpen} onClose={() => setRulesOpen(false)} />
      <NewGameDialog open={newGameOpen} onClose={() => setNewGameOpen(false)} onStart={handleStartGame} />

      <LowTimeGlow
        turnTimeRemaining={state.turnTimeRemaining}
        turnTimeLimit={state.turnTimeLimit}
        currentPlayer={state.currentPlayer}
        phase={state.phase}
      />
    </div>
  );
}
