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
      <div className="min-h-dvh bg-zinc-900 flex items-center justify-center">
        <p className="text-zinc-400">Loading game...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-dvh bg-zinc-900 flex flex-col items-center justify-center gap-4">
        <p className="text-rose-400">{error}</p>
        <Link href="/play" className="text-sm text-zinc-400 hover:text-zinc-200 transition-colors">
          Back to lobby
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-dvh min-w-0 bg-zinc-800 transition-colors flex flex-col">
      <TimerBar
        turnTimeRemaining={state.turnTimeRemaining}
        turnTimeLimit={state.turnTimeLimit}
        currentPlayer={state.currentPlayer}
        phase={state.phase}
      />

      <div className="flex-1 flex min-h-0">
        {/* Nav panel */}
        <nav className="w-56 shrink-0 flex flex-col bg-zinc-900 rounded-2xl border border-zinc-700/50 m-4 p-5">
          <Link
            href="/"
            className="text-2xl font-extrabold tracking-tight text-zinc-100 px-2 py-2"
          >
            Wall Go
          </Link>
          <div className="border-t border-zinc-700/40 mx-2 my-3" />

          {/* Connection status */}
          <div className="flex items-center gap-2 px-3 py-2 text-sm">
            {connectionStatus === 'connected' ? (
              <Wifi size={14} className="text-emerald-400" />
            ) : (
              <WifiOff size={14} className="text-rose-400" />
            )}
            <span className={connectionStatus === 'connected' ? 'text-emerald-400' : 'text-rose-400'}>
              {connectionStatus === 'connected' ? 'Connected' : connectionStatus === 'connecting' ? 'Connecting...' : 'Disconnected'}
            </span>
          </div>

          {/* Opponent status */}
          <div className="flex items-center gap-2 px-3 py-2 text-sm text-zinc-500">
            <span className={`w-2 h-2 rounded-full ${opponentOnline ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
            {opponentOnline ? 'Opponent online' : 'Waiting for opponent'}
          </div>

          {/* Turn indicator */}
          {!isFinished && (
            <div className="px-3 py-2 mt-2">
              <span className={`text-sm font-medium ${isMyTurn ? 'text-indigo-300' : 'text-zinc-500'}`}>
                {isMyTurn ? 'Your turn' : "Opponent's turn"}
              </span>
            </div>
          )}

          <div className="flex-1" />

          {!isFinished && (
            <button
              onClick={handleResignClick}
              className="flex items-center gap-2.5 text-left px-3 py-2.5 text-sm text-zinc-500 hover:text-rose-400 transition-colors cursor-pointer rounded-lg hover:bg-zinc-800/60"
            >
              <Flag size={16} className="opacity-60" /> Resign
            </button>
          )}

          <Link
            href="/play"
            className="flex items-center gap-2.5 text-left px-3 py-2.5 text-sm text-zinc-500 hover:text-zinc-300 transition-colors rounded-lg hover:bg-zinc-800/60"
          >
            <ArrowLeft size={16} className="opacity-60" /> Back to lobby
          </Link>
        </nav>

        {/* Board + info panel */}
        <div className="flex-1 flex items-center justify-center min-w-0 p-6">
          <div className="flex items-start gap-6 w-full max-w-[calc(100dvh-160px+312px)]">
            <div className="flex-1 min-w-0 flex flex-col items-center">
              <Board state={state} onCellClick={handleCellClick} onWallClick={handleWallClick} />
            </div>
            <div className="w-72 shrink-0 flex flex-col gap-3">
              {isFinished ? (
                <GameOverPanel
                  state={state}
                  onPlayAgain={() => router.push('/play')}
                />
              ) : (
                <InfoPanel state={state} isAIThinking={false} />
              )}
            </div>
          </div>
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
