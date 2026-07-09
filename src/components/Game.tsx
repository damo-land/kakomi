'use client';

import { useState, useCallback, useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { Link } from '@/i18n/navigation';
import { MobileNav } from './MobileNav';
import { useAuth } from '@/contexts/AuthContext';
import { useGameStore } from '@/store/GameStoreProvider';
import { useTimer } from '@/hooks/useTimer';
import { useAI } from '@/hooks/useAI';
import { useLocalGameRecorder } from '@/hooks/useLocalGameRecorder';
import { Board } from './Board';
import { GameHead, PlayerRows } from './InfoPanel';
import { NewGameDialog } from './NewGameDialog';
import { GameOverPanel } from './GameOverPanel';
import { MoveHistory } from './MoveHistory';
import { MenuSheet } from './MenuSheet';
import { Sheet } from './brand/Sheet';
import { Wordmark } from './brand/Wordmark';
import { PillButton } from './brand/PillButton';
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
  const { user, profile } = useAuth();
  const [newGameOpen, setNewGameOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const searchParams = useSearchParams();
  const firedGameCompleteRef = useRef(false);
  const isWide = useSyncExternalStore(mqSubscribe, mqSnapshot, mqServerSnapshot);

  useEffect(() => {
    if (searchParams.get('new') !== null) {
      queueMicrotask(() => setNewGameOpen(true));
      window.history.replaceState(null, '', '/');
    }
  }, [searchParams]);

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
    ? !online.isMyTurn || newGameOpen || menuOpen
    : newGameOpen || menuOpen;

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

  const handleAIResign = useCallback((player: PlayerColor) => {
    resign(player);
  }, [resign]);

  const { isAIThinking } = useAI({
    state,
    onAIMove: handleAIMove,
    onAIPlace: handleAIPlace,
    onAIResign: handleAIResign,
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

  // Connection state, as one quiet dot (words would repeat the banner)
  const connectionIndicator = isOnline ? (() => {
    const otherPlayerCount = state.players.length - 1;
    const othersOnline = online.playersOnline.size;
    const allOnline = othersOnline >= otherPlayerCount;
    const connected = online.connectionStatus === 'connected';
    return (
      <span className="flex items-center gap-1.5" title={connected ? 'Connected' : 'Reconnecting'}>
        <span className={`w-1.5 h-1.5 rounded-full ${
          connected && allOnline ? 'bg-mint' : connected ? 'bg-sun' : 'bg-coral'
        }`} />
        {state.players.length > 2 && othersOnline > 0 && (
          <span className="type-label text-faded">{othersOnline + 1}/{state.players.length}</span>
        )}
      </span>
    );
  })() : null;

  // Actions: outlined pill buttons, lowercase words. Undo/redo for bot games,
  // resign otherwise. Centered directly under the board on mobile (the Go-app
  // convention: controls at the board's bottom edge, never in the scroll tail).
  const actionBtn = 'inline-flex items-center justify-center rounded-full border h-10 px-5 text-sm font-medium cursor-pointer transition-colors active:scale-[0.97] disabled:opacity-30 disabled:cursor-default';
  const actionRow = (centered = false) => !isFinished && (
    <div className={`flex items-center gap-3 ${centered ? 'justify-center' : 'w-full'}`}>
      {showUndoRedo ? (
        <>
          <button
            onClick={undo}
            disabled={state.history.length === 0}
            className={`${actionBtn} border-hair text-ink hover:bg-wash hover:border-faded disabled:hover:bg-transparent`}
          >
            undo
          </button>
          <button
            onClick={redo}
            disabled={state.future.length === 0}
            className={`${actionBtn} border-hair text-ink hover:bg-wash hover:border-faded disabled:hover:bg-transparent`}
          >
            redo
          </button>
        </>
      ) : (
        <button
          onClick={handleResign}
          className={`${actionBtn} border-hair text-faded hover:text-coral-deep hover:border-coral`}
        >
          resign
        </button>
      )}
    </div>
  );

  const navLinkClass = 'relative text-[15px] font-medium text-faded hover:text-ink transition-colors pb-2';
  const activeDot = (
    <span aria-hidden className="absolute left-1/2 -translate-x-1/2 bottom-0 w-1.5 h-1.5 rounded-full bg-prime" />
  );

  const gameOverColumn = (
    <>
      <GameOverPanel state={state} onPlayAgain={handlePlayAgain} ratingChange={isOnline ? undefined : ratingChange} analysis={analysis} />
      {isOnline && online.rematchBlock}
    </>
  );

  return (
    <div className="min-h-dvh min-w-0 bg-paper flex flex-col relative">
      {/* Disconnection banner — tone on tone, no alarm */}
      {isOnline && online!.connectionStatus === 'disconnected' && (
        <div className="fixed top-0 left-0 right-0 z-40 flex justify-center py-1.5 bg-coral-faint animate-fade-in">
          <span className="type-label text-coral-deep">Connection lost, reconnecting.</span>
        </div>
      )}

      {isWide ? (
        /* ── Desktop: hairline header, board centre, editorial column right ── */
        <div className="flex-1 flex flex-col min-h-0 relative z-10">
          <header className="flex items-baseline gap-7 px-6 py-4 border-b border-hair">
            <Link href="/" aria-label="kakomi home">
              <Wordmark size={22} />
            </Link>
            {connectionIndicator}
            <nav className="ml-auto flex items-baseline gap-6">
              <Link href="/" className={`${navLinkClass} text-ink`}>
                play
                {activeDot}
              </Link>
              <Link href="/leaderboard" className={navLinkClass}>ranks</Link>
              <Link href={user ? '/profile' : '/login'} className={navLinkClass}>you</Link>
              <button
                onClick={() => setMenuOpen(true)}
                aria-label="Menu"
                className="type-num text-[22px] leading-none text-faded hover:text-ink transition-colors cursor-pointer tracking-wider"
              >
                ···
              </button>
            </nav>
          </header>

          <div className="flex-1 flex items-center justify-center min-w-0 p-6">
            <div className="flex items-start gap-10 w-full max-w-[calc(100dvh-160px+352px)]">
              <div className="flex-1 min-w-0 flex flex-col items-center">
                <Board state={state} onCellClick={handleCellClick} onWallClick={handleWallClick} />
              </div>
              <div className="w-80 shrink-0 flex flex-col gap-4 pt-1">
                {isFinished ? (
                  gameOverColumn
                ) : (
                  <>
                    <GameHead state={state} isAIThinking={isAIThinking} paused={!!(online && !online.isMyTurn)} />
                    <PlayerRows state={state} />
                    {actionRow()}
                    <MoveHistory moveLog={state.moveLog} players={state.players} boardSize={state.boardSize} playerNames={playerNames} />
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ── Mobile: eyebrow → headline → rule → board → actions → rows ── */
        <>
        <div className="flex-1 flex flex-col items-center gap-4 px-6 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-[calc(6rem+env(safe-area-inset-bottom))] overflow-y-auto relative z-10">
          <div className="w-full max-w-md flex items-start justify-between">
            <div className="flex-1 min-w-0">
              <GameHead state={state} isAIThinking={isAIThinking} paused={!!(online && !online.isMyTurn)} />
            </div>
            {connectionIndicator && <div className="pt-1 pl-3">{connectionIndicator}</div>}
          </div>

          <div className="w-full flex flex-col items-center gap-5 mt-8 mb-8">
            <Board state={state} onCellClick={handleCellClick} onWallClick={handleWallClick} />
            {actionRow(true)}
          </div>

          <div className="w-full max-w-md flex flex-col gap-4">
            {!isFinished && (
              <>
                <PlayerRows state={state} />
                <MoveHistory moveLog={state.moveLog} players={state.players} boardSize={state.boardSize} playerNames={playerNames} />
              </>
            )}
            {isFinished && gameOverColumn}
          </div>
        </div>

        <MobileNav onMenu={() => setMenuOpen(true)} />
        </>
      )}

      {/* Overlays: one sheet language */}
      <NewGameDialog open={newGameOpen} onClose={() => setNewGameOpen(false)} onStart={handleStartGame} />
      <MenuSheet
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onNewMatch={handleNewGame}
      />

      {/* Player left (online only) */}
      {online?.playerLeftModal && (
        <Sheet open onClose={online.onDismissPlayerLeft} ariaLabel="Player left">
          <p className="type-title text-ink mb-1.5">
            {getPlayerName(online.playerLeftModal)} left the match.
          </p>
          <p className="type-body text-faded mb-5">The result stands as it is.</p>
          <PillButton small onClick={online.onDismissPlayerLeft}>
            Back to the lobby
          </PillButton>
        </Sheet>
      )}
    </div>
  );
}
