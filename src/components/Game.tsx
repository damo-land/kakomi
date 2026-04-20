'use client';

import { useState, useCallback, useEffect, useSyncExternalStore } from 'react';
import { PlusCircle, HelpCircle, RotateCcw, RotateCw, User, LogOut, Globe, Award, Heart } from 'react-feather';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useGameStore } from '@/store/gameStore';
import { useTimer } from '@/hooks/useTimer';
import { useAI } from '@/hooks/useAI';
import { useLocalGameRecorder } from '@/hooks/useLocalGameRecorder';
import { Board } from './Board';
import { InfoPanel } from './InfoPanel';
import { RulesPanel } from './RulesPanel';
import { TimerBar } from './TimerBar';
import { LowTimeGlow } from './LowTimeGlow';
import { NewGameDialog } from './NewGameDialog';
import { GameOverPanel } from './GameOverPanel';
import { MoveHistory } from './MoveHistory';
import { Pos, WallAction, Handicaps, PlayerColor, AIDifficulty } from '@/lib/types';

const mqSubscribe = (cb: () => void) => {
  const mq = window.matchMedia('(min-width: 768px)');
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};
const mqSnapshot = () => window.matchMedia('(min-width: 768px)').matches;
const mqServerSnapshot = () => false;

const btnClass = 'px-3 py-1.5 rounded-lg text-sm font-medium border whitespace-nowrap transition-all duration-[120ms] cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed bg-surface-raised text-ink-3 border-ink-rule hover:bg-surface-overlay hover:text-ink-1 active:scale-95';

export function Game() {
  const { state, placeStone, selectPiece, moveTo, buildWall, deselect, undo, redo, tickTimer, timeout, newGame, aiMove, aiPlace } = useGameStore();
  const { user, profile, signOut } = useAuth();
  const [rulesOpen, setRulesOpen] = useState(false);
  const [newGameOpen, setNewGameOpen] = useState(false);
  const searchParams = useSearchParams();
  const isWide = useSyncExternalStore(mqSubscribe, mqSnapshot, mqServerSnapshot);

  useEffect(() => {
    if (searchParams.get('new') !== null) {
      setNewGameOpen(true);
      window.history.replaceState(null, '', '/');
    }
  }, [searchParams]);

  const overlayOpen = rulesOpen || newGameOpen;
  const isFinished = state.phase === 'finished';

  const isAITurn = state.aiConfig[state.currentPlayer] !== undefined;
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
    onAIMove: handleAIMove,
    onAIPlace: handleAIPlace,
  });

  // Record completed local games to the user's profile
  const { ratingChange } = useLocalGameRecorder(state, user?.id);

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

  const handleStartGame = useCallback((timeLimit: number, boardSize: number, players: PlayerColor[], handicaps: Handicaps, aiConfig: Partial<Record<PlayerColor, AIDifficulty>>) => {
    newGame(timeLimit, boardSize, players, handicaps, aiConfig);
  }, [newGame]);

  return (
    <div className="min-h-dvh min-w-0 bg-surface-base transition-colors flex flex-col relative overflow-hidden">
      {/* Background flourish */}
      <span aria-hidden className="absolute bottom-[-40px] right-[-20px] text-[240px] font-serif text-surface-raised leading-none pointer-events-none select-none opacity-60">囲</span>
      <TimerBar
        turnTimeRemaining={state.turnTimeRemaining}
        turnTimeLimit={state.turnTimeLimit}
        currentPlayer={state.currentPlayer}
        phase={state.phase}
      />

      {isWide ? (
        /* ── Desktop: full-screen flex row ── */
        <div className={`flex-1 flex min-h-0 ${overlayOpen ? 'blur-sm pointer-events-none' : ''}`}>
          {/* Nav panel */}
          <nav className="w-56 shrink-0 flex flex-col bg-surface-void rounded-2xl border border-ink-rule m-4 p-5">
            <h1 className="flex items-center gap-3 px-2 py-2">
              <span className="font-serif text-accent text-4xl leading-none">囲</span>
              <div className="flex flex-col">
                <span className="font-serif text-ink-1 text-xl font-medium tracking-tight leading-tight">Kakomi</span>
                <span className="text-[11px] text-ink-3 tracking-wide">Wall Go, online.</span>
              </div>
            </h1>
            <div className="border-t border-ink-rule mx-2 my-3" />
            <button
              onClick={handleNewGame}
              className="flex items-center gap-2.5 text-left px-3 py-2.5 text-base text-ink-3 hover:text-ink-1 transition-colors cursor-pointer rounded-lg hover:bg-surface-raised"
            >
              <PlusCircle size={18} className="opacity-60" /> New game
            </button>
            <Link
              href="/play"
              className="flex items-center gap-2.5 text-left px-3 py-2.5 text-base text-ink-3 hover:text-ink-1 transition-colors rounded-lg hover:bg-surface-raised"
            >
              <Globe size={18} className="opacity-60" /> Play online
            </Link>
            <Link
              href="/leaderboard"
              className="flex items-center gap-2.5 text-left px-3 py-2.5 text-base text-ink-3 hover:text-ink-1 transition-colors rounded-lg hover:bg-surface-raised"
            >
              <Award size={18} className="opacity-60" /> Leaderboard
            </Link>
            <Link
              href="/about"
              className="flex items-center gap-2.5 text-left px-3 py-2.5 text-base text-ink-3 hover:text-ink-1 transition-colors rounded-lg hover:bg-surface-raised"
            >
              <Heart size={18} className="opacity-60" /> About
            </Link>
            <div className="flex-1" />
            <button
              onClick={() => setRulesOpen(true)}
              className="flex items-center gap-2.5 text-left px-3 py-2.5 text-base text-ink-4 hover:text-ink-2 transition-colors cursor-pointer rounded-lg hover:bg-surface-raised"
            >
              <HelpCircle size={18} className="opacity-60" /> Rules
            </button>
            {user ? (
              <div className="flex flex-col gap-1 mt-1">
                <Link
                  href="/profile"
                  className="flex items-center gap-2.5 text-left px-3 py-2.5 text-sm text-ink-3 hover:text-ink-1 transition-colors rounded-lg hover:bg-surface-raised"
                >
                  <User size={16} className="opacity-60" />
                  <span className="truncate">{profile?.display_name || profile?.username || 'Profile'}</span>
                </Link>
                <button
                  onClick={() => signOut()}
                  className="flex items-center gap-2.5 text-left px-3 py-2 text-sm text-ink-4 hover:text-ink-2 transition-colors cursor-pointer rounded-lg hover:bg-surface-raised"
                >
                  <LogOut size={16} className="opacity-60" /> Sign out
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                className="flex items-center gap-2.5 text-left px-3 py-2.5 text-sm text-ink-3 hover:text-ink-1 transition-colors rounded-lg hover:bg-surface-raised"
              >
                <User size={16} className="opacity-60" /> Sign in
              </Link>
            )}
          </nav>

          {/* Board + info panel grouped, centered as a unit */}
          <div className="flex-1 flex items-center justify-center min-w-0 p-6">
            <div className="flex items-start gap-6 w-full max-w-[calc(100dvh-160px+312px)]">
              <div className="flex-1 min-w-0 flex flex-col items-center">
                <Board state={state} onCellClick={handleCellClick} onWallClick={handleWallClick} />
              </div>
              <div className="w-72 shrink-0 flex flex-col gap-3">
                {isFinished ? (
                  <GameOverPanel state={state} onPlayAgain={handleNewGame} ratingChange={ratingChange} />
                ) : (
                  <>
                    <InfoPanel state={state} isAIThinking={isAIThinking} />
                    <div className="flex gap-2">
                      <button onClick={undo} disabled={state.history.length === 0} className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-base text-ink-2 hover:text-ink-1 hover:bg-surface-raised transition-colors cursor-pointer disabled:text-ink-4 disabled:cursor-not-allowed disabled:hover:bg-transparent">
                        <RotateCcw size={18} /> Undo
                      </button>
                      <button onClick={redo} disabled={state.future.length === 0} className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-base text-ink-2 hover:text-ink-1 hover:bg-surface-raised transition-colors cursor-pointer disabled:text-ink-4 disabled:cursor-not-allowed disabled:hover:bg-transparent">
                        <RotateCw size={18} /> Redo
                      </button>
                    </div>
                    <MoveHistory moveLog={state.moveLog} players={state.players} boardSize={state.boardSize} />
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ── Mobile: stacked ── */
        <div className={`flex-1 flex flex-col items-center justify-center gap-4 px-4 py-6 ${
          overlayOpen ? 'blur-sm pointer-events-none' : ''
        }`}>
          <div className="w-full max-w-md flex flex-row gap-1.5">
            <h1 className="flex items-center gap-2 mr-auto">
              <span className="font-serif text-accent text-2xl leading-none">囲</span>
              <div className="flex flex-col">
                <span className="font-serif text-ink-1 text-lg font-medium tracking-tight leading-tight">Kakomi</span>
                <span className="text-[10px] text-ink-4 tracking-wide">Wall Go, online.</span>
              </div>
            </h1>
            <Link href="/play" className={btnClass}>
              Online
            </Link>
            <button onClick={handleNewGame} className={btnClass}>
              New game
            </button>
            <button onClick={() => setRulesOpen(true)} className={btnClass}>
              Rules
            </button>
            {user ? (
              <Link href="/profile" className={btnClass}>
                <User size={14} />
              </Link>
            ) : (
              <Link href="/login" className={btnClass}>
                Sign in
              </Link>
            )}
          </div>

          <Board state={state} onCellClick={handleCellClick} onWallClick={handleWallClick} />
          {!isFinished && (
            <div className="flex gap-2">
              <button onClick={undo} disabled={state.history.length === 0} className={`${btnClass} flex items-center gap-1`}>
                <RotateCcw size={14} /> Undo
              </button>
              <button onClick={redo} disabled={state.future.length === 0} className={`${btnClass} flex items-center gap-1`}>
                <RotateCw size={14} /> Redo
              </button>
            </div>
          )}

          <div className="w-full max-w-md flex flex-col gap-4">
            <InfoPanel state={state} isAIThinking={isAIThinking} />
            {isFinished && (
              <GameOverPanel state={state} onPlayAgain={handleNewGame} ratingChange={ratingChange} />
            )}
          </div>
        </div>
      )}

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
