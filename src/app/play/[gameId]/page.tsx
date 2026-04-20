'use client';

import { useEffect, useState, useCallback, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Wifi, WifiOff, Flag } from 'react-feather';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useGameStore } from '@/store/gameStore';
import { useMultiplayerSync } from '@/hooks/useMultiplayerSync';
import { useGameRecorder } from '@/hooks/useGameRecorder';
import { useTimer } from '@/hooks/useTimer';
import { Board } from '@/components/Board';
import { InfoPanel } from '@/components/InfoPanel';
import { GameOverPanel } from '@/components/GameOverPanel';
import { MoveHistory } from '@/components/MoveHistory';
import { TimerBar } from '@/components/TimerBar';
import { LowTimeGlow } from '@/components/LowTimeGlow';
import type { GameRecord } from '@/lib/supabase/types';
import type { Pos, WallAction, PlayerColor, Handicaps, PlayerAction } from '@/lib/types';

export default function OnlineGamePage({ params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = use(params);
  const { user } = useAuth();
  const router = useRouter();
  const [gameRecord, setGameRecord] = useState<GameRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const {
    state,
    placeStone,
    selectPiece,
    moveTo,
    buildWall,
    deselect,
    tickTimer,
    timeout,
    setOnlineGame,
    remoteAction,
    remotePlace,
    resign,
  } = useGameStore();

  const { recordMove } = useGameRecorder(state);

  // Fetch game record
  useEffect(() => {
    const supabase = createClient();
    supabase
      .from('games')
      .select('*')
      .eq('id', gameId)
      .single()
      .then(({ data, error: err }: { data: unknown; error: unknown }) => {
        if (err || !data) {
          setError('Game not found');
          setLoading(false);
          return;
        }
        setGameRecord(data as GameRecord);
        setLoading(false);
      });
  }, [gameId]);

  // Initialize game state once we have the record
  useEffect(() => {
    if (!gameRecord || !user) return;
    if (state.gameId === gameId) return; // already initialized

    const localPlayer: PlayerColor = gameRecord.player_r === user.id ? 'R' : 'B';
    const handicaps: Handicaps = {};
    if (gameRecord.handicaps) {
      for (const [k, v] of Object.entries(gameRecord.handicaps)) {
        handicaps[k as PlayerColor] = v as number;
      }
    }

    setOnlineGame(
      gameId,
      localPlayer,
      gameRecord.board_size,
      gameRecord.time_limit,
      ['R', 'B'],
      handicaps,
    );
  }, [gameRecord, user, gameId, state.gameId, setOnlineGame]);

  const handleRemoteAction = useCallback((action: PlayerAction) => {
    remoteAction(action);
  }, [remoteAction]);

  const handleRemotePlace = useCallback((pos: Pos) => {
    remotePlace(pos);
  }, [remotePlace]);

  const handleResign = useCallback((player: PlayerColor) => {
    resign(player);
  }, [resign]);

  const handleRecordMove = useCallback((move: import('@/lib/supabase/types').SerializedMove) => {
    recordMove(move);
  }, [recordMove]);

  // Multiplayer sync — only activate when game is initialized
  const isInitialized = state.gameId === gameId && state.localPlayer !== null;

  const {
    connectionStatus,
    opponentOnline,
    broadcastAction,
    broadcastPlacement,
    broadcastResign,
  } = useMultiplayerSync({
    gameId,
    localPlayer: state.localPlayer || 'R',
    state,
    onRemoteAction: handleRemoteAction,
    onRemotePlace: handleRemotePlace,
    onResign: handleResign,
    onRecordMove: handleRecordMove,
  });

  const isMyTurn = state.currentPlayer === state.localPlayer;
  const isFinished = state.phase === 'finished';
  const timerPaused = !isMyTurn;

  useTimer(state.phase, state.turnTimeRemaining, state.turnTimeLimit, tickTimer, timeout, timerPaused);

  // Handle cell clicks — only allow when it's our turn
  const handleCellClick = useCallback((pos: Pos) => {
    if (!isMyTurn || !isInitialized) return;

    switch (state.phase) {
      case 'placing':
        placeStone(pos);
        broadcastPlacement(pos);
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
  }, [isMyTurn, isInitialized, state.phase, state.board, state.currentPlayer, state.selectedPiece, placeStone, selectPiece, moveTo, deselect, broadcastPlacement]);

  const handleWallClick = useCallback((wall: WallAction) => {
    if (!isMyTurn || !isInitialized) return;
    if (state.phase === 'walling') {
      // We need to capture the full action to broadcast
      // The action is: from selectedPiece, to movedTo, wall
      if (state.selectedPiece && state.movedTo) {
        const action: PlayerAction = {
          from: state.selectedPiece,
          to: state.movedTo,
          wall,
        };
        broadcastAction(action);
      }
      buildWall(wall);
    }
  }, [state.phase, state.selectedPiece, state.movedTo, isMyTurn, isInitialized, buildWall, broadcastAction]);

  const handleResignClick = useCallback(() => {
    if (!state.localPlayer || isFinished) return;
    broadcastResign();
    resign(state.localPlayer);
  }, [state.localPlayer, isFinished, broadcastResign, resign]);

  if (loading) {
    return (
      <div className="min-h-dvh bg-surface-void flex items-center justify-center">
        <p className="text-ink-3">Loading game...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-dvh bg-surface-void flex flex-col items-center justify-center gap-4">
        <p className="text-sem-error">{error}</p>
        <Link href="/play" className="text-sm text-ink-3 hover:text-ink-1 transition-colors">
          Back to lobby
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-dvh min-w-0 bg-surface-base transition-colors flex flex-col relative overflow-hidden">
      {/* Background flourish — faded 囲 kanji */}
      <span aria-hidden className="absolute bottom-[-40px] right-[-20px] text-[240px] font-serif text-surface-raised leading-none pointer-events-none select-none opacity-60">囲</span>

      <TimerBar
        turnTimeRemaining={state.turnTimeRemaining}
        turnTimeLimit={state.turnTimeLimit}
        currentPlayer={state.currentPlayer}
        phase={state.phase}
      />

      <div className="flex-1 flex min-h-0 relative z-10">
        {/* Left — Player HUD */}
        <div className="w-60 shrink-0 flex flex-col m-4 gap-3">
          {/* Brand + nav */}
          <div className="flex items-center justify-between">
            <Link href="/" className="flex items-center gap-2">
              <span className="font-serif text-accent text-xl leading-none">囲</span>
              <div className="flex flex-col">
                <span className="font-serif text-ink-1 text-base font-medium tracking-tight leading-tight">Kakomi</span>
                <span className="text-[9px] text-ink-4 tracking-wide">Wall Go, online.</span>
              </div>
            </Link>
            <div className="flex items-center gap-1.5">
              {connectionStatus === 'connected' ? (
                <Wifi size={12} className="text-sem-win" />
              ) : (
                <WifiOff size={12} className="text-sem-error" />
              )}
              <span className={`w-2 h-2 rounded-full ${opponentOnline ? 'bg-sem-win' : 'bg-ink-4'}`} />
            </div>
          </div>

          {/* Players label */}
          <span className="font-mono text-[11px] tracking-[0.14em] uppercase text-ink-3">Players · {state.players.length}</span>

          {/* Player HUD cards */}
          <InfoPanel state={state} isAIThinking={false} />

          <div className="flex-1" />

          {/* Actions at bottom */}
          {!isFinished && (
            <button
              onClick={handleResignClick}
              className="flex items-center gap-2.5 text-left px-3 py-2.5 text-sm text-ink-4 hover:text-sem-error transition-colors cursor-pointer rounded-lg hover:bg-surface-raised"
            >
              <Flag size={16} className="opacity-60" /> Resign
            </button>
          )}
          <Link
            href="/play"
            className="flex items-center gap-2.5 text-left px-3 py-2.5 text-sm text-ink-4 hover:text-ink-2 transition-colors rounded-lg hover:bg-surface-raised"
          >
            <ArrowLeft size={16} className="opacity-60" /> Back to lobby
          </Link>
        </div>

        {/* Center — Board */}
        <div className="flex-1 flex flex-col items-center justify-center min-w-0 p-4">
          {/* Phase banner */}
          {!isFinished && (
            <div className="flex items-center gap-3 px-5 py-2.5 mb-4 bg-surface-sunken border border-ink-rule rounded-md">
              <span className="w-2 h-2 rounded-full bg-accent shadow-[0_0_8px_var(--accent)]" />
              <span className="font-serif font-medium text-ink-1">
                {state.phase === 'placing' ? 'Placement phase' : isMyTurn ? 'Your move' : "Opponent's move"}
              </span>
            </div>
          )}
          <Board state={state} onCellClick={handleCellClick} onWallClick={handleWallClick} />
        </div>

        {/* Right — Info panel / Game over */}
        <div className="w-72 shrink-0 flex flex-col gap-3 m-4">
          {isFinished ? (
            <GameOverPanel
              state={state}
              onPlayAgain={() => router.push('/play')}
            />
          ) : (
            <>
              {/* Timer card */}
              {state.turnTimeLimit > 0 && (
                <div className="bg-surface-raised rounded-xl border border-ink-rule p-4">
                  <span className="font-mono text-[11px] tracking-[0.14em] uppercase text-ink-3">Your time</span>
                  <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-ink-1">
                    {Math.floor(state.turnTimeRemaining / 60).toString().padStart(2, '0')}:{(state.turnTimeRemaining % 60).toString().padStart(2, '0')}
                  </div>
                  {/* Progress bar */}
                  <div className="mt-3 h-1 bg-surface-sunken rounded-full overflow-hidden">
                    <div
                      className="h-full bg-accent transition-all duration-1000 ease-linear rounded-full"
                      style={{ width: `${Math.max(0, (state.turnTimeRemaining / state.turnTimeLimit) * 100)}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Turn indicator */}
              <div className="px-4 py-3 bg-surface-raised rounded-xl border border-ink-rule">
                <span className={`text-sm font-medium ${isMyTurn ? 'text-accent' : 'text-ink-4'}`}>
                  {isMyTurn ? 'Your turn' : "Opponent's turn"}
                </span>
              </div>

              <MoveHistory moveLog={state.moveLog} players={state.players} boardSize={state.boardSize} />
            </>
          )}
        </div>
      </div>

      <LowTimeGlow
        turnTimeRemaining={state.turnTimeRemaining}
        turnTimeLimit={state.turnTimeLimit}
        currentPlayer={state.currentPlayer}
        phase={state.phase}
      />
    </div>
  );
}
