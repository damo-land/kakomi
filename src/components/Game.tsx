'use client';

import { useState, useCallback, useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { PlusCircle, HelpCircle, RotateCcw, RotateCw, User, LogOut, Award, Heart, Flag, Wifi, WifiOff } from 'react-feather';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { MobileNav } from './MobileNav';
import { useAuth } from '@/contexts/AuthContext';
import { useGameStore } from '@/store/GameStoreProvider';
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
import { useGameAnalysis } from '@/hooks/useGameAnalysis';
import { PLAYER_CONFIG, type Pos, type WallAction, type Handicaps, type PlayerColor, type AIDifficulty, type PlayerAction } from '@/lib/types';
import type { ConnectionStatus } from '@/hooks/useMultiplayerSync';
import { trackEvent } from '@/lib/clarity';

const mqSubscribe = (cb: () => void) => {
  const mq = window.matchMedia('(min-width: 768px)');
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};
const mqSnapshot = () => window.matchMedia('(min-width: 768px)').matches;
const mqServerSnapshot = () => false;

const btnClass = 'px-3 py-1.5 rounded-lg text-sm font-medium border whitespace-nowrap transition-all duration-[120ms] cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed bg-surface-raised text-ink-3 border-ink-rule hover:bg-surface-overlay hover:text-ink-1 active:scale-95';

export interface OnlineProps {
  connectionStatus: ConnectionStatus;
  playersOnline: Set<PlayerColor>;
  onResign: () => void;
  onPlayAgain: () => void;
  onBroadcastPlacement: (pos: Pos) => void;
  onBroadcastAction: (action: PlayerAction) => void;
  isMyTurn: boolean;
  rematchBlock: ReactNode;
  playerLeftModal: PlayerColor | null;
  onDismissPlayerLeft: () => void;
}

interface GameProps {
  online?: OnlineProps;
}

export function Game({ online }: GameProps) {
  const { state, placeStone, selectPiece, moveTo, buildWall, reselectPiece, undo, redo, tickTimer, timeout, newGame, aiMove, aiPlace, resign } = useGameStore();
  const { user, profile, signOut } = useAuth();
  const [rulesOpen, setRulesOpen] = useState(false);
  const [newGameOpen, setNewGameOpen] = useState(false);
  const searchParams = useSearchParams();
  const firedGameCompleteRef = useRef(false);
  const isWide = useSyncExternalStore(mqSubscribe, mqSnapshot, mqServerSnapshot);

  useEffect(() => {
    if (searchParams.get('new') !== null) {
      queueMicrotask(() => setNewGameOpen(true));
      window.history.replaceState(null, '', '/');
    }
  }, [searchParams]);

  const overlayOpen = rulesOpen || newGameOpen;
  const isFinished = state.phase === 'finished';
  const isOnline = !!online;
  const hasAI = Object.keys(state.aiConfig).length > 0;
  const showUndoRedo = hasAI && !isOnline;

  const humanPlayers = state.players.filter(p => state.aiConfig[p] === undefined);
  const soloHumanColor = humanPlayers.length === 1 ? humanPlayers[0] : null;
  function getPlayerName(player: PlayerColor): string {
    const identity = state.userIdentities[player];
    if (state.mode === 'online' && identity?.name) return identity.name;
    if (state.mode === 'local' && player === soloHumanColor && profile?.display_name) return profile.display_name;
    return PLAYER_CONFIG[player].displayName;
  }
  const playerNames = Object.fromEntries(state.players.map(p => [p, getPlayerName(p)])) as Record<PlayerColor, string>;

  const isAITurn = state.aiConfig[state.currentPlayer] !== undefined;
  const timerPaused = isOnline
    ? !online.isMyTurn || rulesOpen || newGameOpen
    : rulesOpen || newGameOpen;

  // In online games the timer only runs on our own turn, so a timeout means we
  // ran out of time — resign rather than auto-resolve (which would never be
  // broadcast to the opponent and would cause a desync).
  const handleTimeout = useCallback(() => {
    if (isOnline) {
      online!.onResign();
    } else {
      timeout();
    }
  }, [isOnline, online, timeout]);

  useTimer(state.phase, state.turnTimeRemaining, state.turnTimeLimit, tickTimer, handleTimeout, timerPaused, state.currentPlayer);

  const handleAIMove = useCallback((action: PlayerAction | null) => {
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

  // Post-game AI analysis (7×7 2-player only)
  const analysis = useGameAnalysis(state);

  const handleCellClick = useCallback((pos: Pos) => {
    if (isOnline && !online.isMyTurn) return;
    if (!isOnline && isAITurn) return;

    switch (state.phase) {
      case 'placing':
        // Guard: skip no-op placements (occupied cell) to avoid spurious broadcast messages
        if (state.board[pos.y][pos.x].stone === null) {
          placeStone(pos);
          if (isOnline) online.onBroadcastPlacement(pos);
        }
        break;
      case 'selecting':
        selectPiece(pos);
        break;
      case 'moving': {
        const clickedStone = state.board[pos.y][pos.x].stone;
        if (clickedStone === state.currentPlayer && !(state.selectedPiece && state.selectedPiece.x === pos.x && state.selectedPiece.y === pos.y)) {
          reselectPiece(pos);
          return;
        }
        moveTo(pos);
        break;
      }
    }
  }, [state.phase, state.board, state.currentPlayer, state.selectedPiece, isAITurn, isOnline, online, placeStone, selectPiece, moveTo, reselectPiece]);

  const handleWallClick = useCallback((wall: WallAction) => {
    if (isOnline && !online.isMyTurn) return;
    if (!isOnline && isAITurn) return;
    if (state.phase === 'walling') {
      if (isOnline && state.selectedPiece && state.movedTo) {
        online.onBroadcastAction({
          from: state.selectedPiece,
          to: state.movedTo,
          wall,
        });
      }
      buildWall(wall);
    }
  }, [state.phase, state.selectedPiece, state.movedTo, isAITurn, isOnline, online, buildWall]);

  const handleNewGame = useCallback(() => {
    setNewGameOpen(true);
  }, []);

  const handleStartGame = useCallback((timeLimit: number, boardSize: number, players: PlayerColor[], handicaps: Handicaps, aiConfig: Partial<Record<PlayerColor, AIDifficulty>>) => {
    firedGameCompleteRef.current = false;
    trackEvent('game_start_local');
    newGame(timeLimit, boardSize, players, handicaps, aiConfig);
  }, [newGame]);

  const handleResign = useCallback(() => {
    trackEvent('resign');
    if (isOnline) {
      online.onResign();
    } else {
      resign(state.currentPlayer);
    }
  }, [isOnline, online, resign, state.currentPlayer]);

  useEffect(() => {
    if (state.phase === 'finished' && !firedGameCompleteRef.current) {
      firedGameCompleteRef.current = true;
      trackEvent('game_complete');
    }
  }, [state.phase]);

  const handlePlayAgain = isOnline ? online.onPlayAgain : handleNewGame;

  // Connection indicator for online mode
  const connectionIndicator = isOnline ? (() => {
    const otherPlayerCount = state.players.length - 1;
    const othersOnline = online.playersOnline.size;
    const allOnline = othersOnline >= otherPlayerCount;
    return (
      <div className="flex items-center gap-1.5 ml-auto">
        {online.connectionStatus === 'connected' ? (
          <Wifi size={12} className="text-sem-win" />
        ) : (
          <WifiOff size={12} className="text-sem-error" />
        )}
        <span className={`w-2 h-2 rounded-full ${allOnline ? 'bg-sem-win' : othersOnline > 0 ? 'bg-amber-400' : 'bg-ink-4'}`} />
        {state.players.length > 2 && othersOnline > 0 && (
          <span className="text-[10px] text-ink-3">{othersOnline + 1}/{state.players.length}</span>
        )}
      </div>
    );
  })() : null;

  // Action buttons: undo/redo for AI games, resign for human games
  const actionButtons = !isFinished && (
    showUndoRedo ? (
      <div className="flex gap-2">
        <button onClick={undo} disabled={state.history.length === 0} className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-base text-ink-2 hover:text-ink-1 hover:bg-surface-raised transition-colors cursor-pointer disabled:text-ink-4 disabled:cursor-not-allowed disabled:hover:bg-transparent">
          <RotateCcw size={18} /> Undo
        </button>
        <button onClick={redo} disabled={state.future.length === 0} className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-base text-ink-2 hover:text-ink-1 hover:bg-surface-raised transition-colors cursor-pointer disabled:text-ink-4 disabled:cursor-not-allowed disabled:hover:bg-transparent">
          <RotateCw size={18} /> Redo
        </button>
      </div>
    ) : (
      <button
        onClick={handleResign}
        className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-base text-ink-3 hover:text-sem-error hover:bg-surface-raised transition-colors cursor-pointer"
      >
        <Flag size={18} /> Resign
      </button>
    )
  );

  // Mobile action buttons
  const mobileActionButtons = !isFinished && (
    showUndoRedo ? (
      <div className="flex gap-2">
        <button onClick={undo} disabled={state.history.length === 0} className={`${btnClass} flex items-center gap-1`}>
          <RotateCcw size={14} /> Undo
        </button>
        <button onClick={redo} disabled={state.future.length === 0} className={`${btnClass} flex items-center gap-1`}>
          <RotateCw size={14} /> Redo
        </button>
      </div>
    ) : (
      <button onClick={handleResign} className={`${btnClass} flex items-center gap-1 hover:!text-sem-error`}>
        <Flag size={14} /> Resign
      </button>
    )
  );

  return (
    <div className="min-h-dvh min-w-0 bg-surface-base transition-colors flex flex-col relative overflow-hidden">
      {/* Background flourish — behind all content */}
      <span aria-hidden className="absolute bottom-[-40px] right-[-20px] text-[240px] font-serif text-surface-raised leading-none pointer-events-none select-none opacity-60 z-0">囲</span>
      <TimerBar
        turnTimeRemaining={state.turnTimeRemaining}
        turnTimeLimit={state.turnTimeLimit}
        currentPlayer={state.currentPlayer}
        phase={state.phase}
        dimmed={isOnline && !online!.isMyTurn}
      />

      {/* Disconnection banner — shown when online and connection is lost */}
      {isOnline && online!.connectionStatus === 'disconnected' && (
        <div className="fixed top-1.5 left-0 right-0 z-40 flex justify-center py-1.5 bg-sem-error/90 backdrop-blur-sm animate-fade-in">
          <span className="text-[12px] font-medium text-white tracking-wide">Connection lost — reconnecting…</span>
        </div>
      )}

      {isWide ? (
        /* ── Desktop: full-screen flex row ── */
        <div className={`flex-1 flex min-h-0 relative z-10 ${overlayOpen ? 'blur-sm pointer-events-none' : ''}`}>
          {/* Nav panel */}
          <nav className="w-56 shrink-0 flex flex-col bg-surface-void rounded-2xl border border-ink-rule m-4 p-5">
            <h1 className="flex items-center gap-3 px-2 py-2">
              <Link href="/" className="flex items-center gap-3">
                <span className="font-serif text-accent text-4xl leading-none">囲</span>
                <div className="flex flex-col">
                  <span className="font-serif text-ink-1 text-xl font-medium tracking-tight leading-tight">Kakomi</span>
                  <span className="text-[11px] text-ink-3 tracking-wide">Wall Go, online.</span>
                </div>
              </Link>
              {connectionIndicator}
            </h1>
            <div className="border-t border-ink-rule mx-2 my-3" />
            <button
              onClick={handleNewGame}
              className="flex items-center gap-2.5 text-left px-3 py-2.5 text-base text-ink-3 hover:text-ink-1 transition-colors cursor-pointer rounded-lg hover:bg-surface-raised"
            >
              <PlusCircle size={18} className="opacity-60" /> New match
            </button>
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
                  <>
                    <GameOverPanel state={state} onPlayAgain={handlePlayAgain} ratingChange={isOnline ? undefined : ratingChange} analysis={analysis} />
                    {isOnline && online.rematchBlock}
                  </>
                ) : (
                  <>
                    <InfoPanel state={state} isAIThinking={isAIThinking} />
                    {actionButtons}
                    <MoveHistory moveLog={state.moveLog} players={state.players} boardSize={state.boardSize} playerNames={playerNames} />
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ── Mobile: stacked with shared bottom nav ── */
        <>
        <div className={`flex-1 flex flex-col items-center gap-3 px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(6rem+env(safe-area-inset-bottom))] overflow-y-auto relative z-10 ${
          overlayOpen ? 'blur-sm pointer-events-none' : ''
        }`}>
          {/* Connection indicator for mobile online */}
          {isOnline && (
            <div className="w-full flex justify-end">
              {connectionIndicator}
            </div>
          )}

          <Board state={state} onCellClick={handleCellClick} onWallClick={handleWallClick} />
          {mobileActionButtons}

          <div className="w-full max-w-md flex flex-col gap-4">
            <InfoPanel state={state} isAIThinking={isAIThinking} />
            {!isFinished && (
              <MoveHistory moveLog={state.moveLog} players={state.players} boardSize={state.boardSize} playerNames={playerNames} />
            )}
            {isFinished && (
              <>
                <GameOverPanel state={state} onPlayAgain={handlePlayAgain} ratingChange={isOnline ? undefined : ratingChange} analysis={analysis} />
                {isOnline && online.rematchBlock}
              </>
            )}
          </div>
        </div>

        <MobileNav onNewGame={handleNewGame} onRules={() => setRulesOpen(true)} />
        </>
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

      {/* Player left modal (online only) */}
      {online?.playerLeftModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-surface-raised rounded-2xl border border-ink-rule p-7 max-w-sm w-full mx-4 flex flex-col gap-4 items-center text-center animate-fade-in">
            <h2 className="text-xl font-serif font-medium text-ink-1">Player left</h2>
            <p className="text-[15px] leading-[23px] text-ink-2">
              {getPlayerName(online.playerLeftModal)} has left the match.
            </p>
            <button
              onClick={online.onDismissPlayerLeft}
              className="px-5 py-2.5 rounded-lg bg-accent text-surface-void font-bold text-[15px] hover:brightness-110 shadow-md shadow-accent/20 transition-all cursor-pointer"
            >
              Back to lobby
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
