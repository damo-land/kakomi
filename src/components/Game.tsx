'use client';

import { useState, useCallback } from 'react';
import { useGameStore } from '@/store/gameStore';
import { useTimer } from '@/hooks/useTimer';
import { useAI } from '@/hooks/useAI';
import { Board } from './Board';
import { GameInfo } from './GameInfo';
import { RulesPanel } from './RulesPanel';
import { TimerBar } from './TimerBar';
import { LowTimeGlow } from './LowTimeGlow';
import { NewGameDialog } from './NewGameDialog';
import { GameOverOverlay } from './GameOverOverlay';
import { Pos, WallAction, Handicap, PlayerColor, AIDifficulty } from '@/lib/types';

export function Game() {
  const { state, placeStone, selectPiece, moveTo, buildWall, deselect, undo, redo, tickTimer, timeout, newGame, aiMove, aiPlace } = useGameStore();
  const [rulesOpen, setRulesOpen] = useState(false);
  const [newGameOpen, setNewGameOpen] = useState(false);

  const overlayOpen = rulesOpen || newGameOpen || state.phase === 'finished';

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
    // Block human input during AI turns
    if (isAITurn) return;
    switch (state.phase) {
      case 'placing':
        placeStone(pos);
        break;
      case 'selecting':
        selectPiece(pos);
        break;
      case 'moving': {
        // If clicking on a different own stone, deselect and reselect
        const clickedStone = state.board[pos.y][pos.x].stone;
        if (clickedStone === state.currentPlayer && !(state.selectedPiece && state.selectedPiece.x === pos.x && state.selectedPiece.y === pos.y)) {
          deselect();
          // Use setTimeout(0) so the deselect reducer runs first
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

  return (
    <div className="flex flex-col items-center gap-4 py-4 min-h-dvh min-w-0 bg-zinc-800 transition-colors p-4 pb-12">
      {/* Game content — blurred when overlays are open */}
      <div className={`flex flex-col items-center gap-4 w-full transition-all duration-300 ${
        overlayOpen ? 'blur-sm pointer-events-none' : ''
      }`}>
        <TimerBar
          turnTimeRemaining={state.turnTimeRemaining}
          turnTimeLimit={state.turnTimeLimit}
          currentPlayer={state.currentPlayer}
          phase={state.phase}
        />

        <GameInfo state={state} onUndo={undo} onRedo={redo} onNewGame={handleNewGame} isAIThinking={isAIThinking} />
        <Board state={state} onCellClick={handleCellClick} onWallClick={handleWallClick} />

        <button
          onClick={() => setRulesOpen(true)}
          className="bg-transparent border-0 shadow-none px-2 py-1 text-sm text-zinc-500 hover:underline hover:text-zinc-300 transition-colors cursor-pointer mt-3"
        >
          Game rules
        </button>
      </div>

      {/* Overlays — outside blur wrapper */}
      <RulesPanel open={rulesOpen} onClose={() => setRulesOpen(false)} />
      <NewGameDialog open={newGameOpen} onClose={() => setNewGameOpen(false)} onStart={handleStartGame} />
      <GameOverOverlay state={state} onPlayAgain={handleNewGame} />

      <LowTimeGlow
        turnTimeRemaining={state.turnTimeRemaining}
        turnTimeLimit={state.turnTimeLimit}
        currentPlayer={state.currentPlayer}
        phase={state.phase}
      />
    </div>
  );
}
