'use client';

import { useEffect, useState, useCallback, use, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Wifi, WifiOff, Flag, Copy, Check } from 'react-feather';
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
import { MobileNav } from '@/components/MobileNav';
import type { GameRecord } from '@/lib/supabase/types';
import type { Pos, WallAction, PlayerColor, Handicaps, PlayerAction } from '@/lib/types';

const mqSubscribe = (cb: () => void) => {
  const mq = window.matchMedia('(min-width: 768px)');
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};
const mqSnapshot = () => window.matchMedia('(min-width: 768px)').matches;
const mqServerSnapshot = () => false;

export default function OnlineGamePage({ params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = use(params);
  const { user } = useAuth();
  const router = useRouter();
  const [gameRecord, setGameRecord] = useState<GameRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [waitingForOpponent, setWaitingForOpponent] = useState(false);
  const [copied, setCopied] = useState(false);
  const [rematchState, setRematchState] = useState<'idle' | 'requesting' | 'received' | 'declined'>('idle');
  const [opponentLeftModal, setOpponentLeftModal] = useState(false);
  const isWide = useSyncExternalStore(mqSubscribe, mqSnapshot, mqServerSnapshot);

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
        const record = data as GameRecord;
        setGameRecord(record);

        // Check if this is an invite game waiting for opponent
        if (record.invite_code && !record.player_b) {
          setWaitingForOpponent(true);
        }

        setLoading(false);
      });
  }, [gameId]);

  // Listen for opponent joining (invite games)
  // Uses both postgres_changes (instant if enabled) and polling (fallback)
  useEffect(() => {
    if (!waitingForOpponent) return;

    const supabase = createClient();

    // Try realtime subscription (requires games table in Supabase Realtime publication)
    const channel = supabase
      .channel(`invite-wait-${gameId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'games', filter: `id=eq.${gameId}` },
        (payload: { new: Record<string, unknown> }) => {
          const updated = payload.new;
          if (updated.player_b && updated.player_r) {
            setGameRecord(updated as unknown as GameRecord);
            setWaitingForOpponent(false);
          }
        },
      )
      .subscribe();

    // Polling fallback — check every 3 seconds
    const poll = setInterval(() => {
      supabase
        .from('games')
        .select('*')
        .eq('id', gameId)
        .single()
        .then(({ data }: { data: unknown }) => {
          const record = data as GameRecord | null;
          if (record && record.player_b) {
            setGameRecord(record);
            setWaitingForOpponent(false);
          }
        });
    }, 3000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(poll);
    };
  }, [waitingForOpponent, gameId]);

  // Initialize game state once we have the record with both players
  // Fetches profiles first so real names are shown
  useEffect(() => {
    if (!gameRecord || !user || !gameRecord.player_r || !gameRecord.player_b) return;
    if (state.gameId === gameId) return; // already initialized

    const supabase = createClient();
    const playerIds = [gameRecord.player_r, gameRecord.player_b];

    supabase
      .from('profiles')
      .select('id, display_name, username, avatar_seed')
      .in('id', playerIds)
      .then(({ data }: { data: { id: string; display_name: string | null; username: string; avatar_seed: number }[] | null }) => {
        const localPlayer: PlayerColor = gameRecord.player_r === user.id ? 'R' : 'B';
        const handicaps: Handicaps = {};
        if (gameRecord.handicaps) {
          for (const [k, v] of Object.entries(gameRecord.handicaps)) {
            handicaps[k as PlayerColor] = v as number;
          }
        }

        // Build identities from profiles
        const identities: Partial<Record<PlayerColor, { name: string; seed: number }>> = {};
        if (data) {
          for (const profile of data) {
            const color: PlayerColor = profile.id === gameRecord.player_r ? 'R' : 'B';
            identities[color] = {
              name: profile.display_name || profile.username,
              seed: profile.avatar_seed,
            };
          }
        }

        setOnlineGame(
          gameId,
          localPlayer,
          gameRecord.board_size,
          gameRecord.time_limit,
          ['R', 'B'],
          handicaps,
          Object.keys(identities).length > 0 ? identities : undefined,
        );
      });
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

  const handleRematchRequest = useCallback(() => {
    setRematchState('received');
  }, []);

  const handleRematchAccept = useCallback((newGameId: string) => {
    router.push(`/play/${newGameId}?player=${state.localPlayer === 'R' ? 'B' : 'R'}`);
  }, [router, state.localPlayer]);

  const handleRematchDecline = useCallback(() => {
    setRematchState('declined');
  }, []);

  const handleOpponentLeft = useCallback(() => {
    setOpponentLeftModal(true);
  }, []);

  // Multiplayer sync — only activate when game is initialized
  const isInitialized = state.gameId === gameId && state.localPlayer !== null;

  const {
    connectionStatus,
    opponentOnline,
    broadcastAction,
    broadcastPlacement,
    broadcastResign,
    broadcastRematchRequest,
    broadcastRematchAccept,
    broadcastRematchDecline,
    broadcastLeft,
  } = useMultiplayerSync({
    gameId,
    localPlayer: state.localPlayer || 'R',
    state,
    onRemoteAction: handleRemoteAction,
    onRemotePlace: handleRemotePlace,
    onResign: handleResign,
    onRecordMove: handleRecordMove,
    onRematchRequest: handleRematchRequest,
    onRematchAccept: handleRematchAccept,
    onRematchDecline: handleRematchDecline,
    onOpponentLeft: handleOpponentLeft,
  });

  // Broadcast 'left' on tab close/refresh (client-side nav is handled by hook cleanup)
  useEffect(() => {
    const handleBeforeUnload = () => {
      broadcastLeft();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [broadcastLeft]);

  const isMyTurn = state.currentPlayer === state.localPlayer;
  const isFinished = state.phase === 'finished';
  const timerPaused = !isMyTurn || waitingForOpponent;

  useTimer(state.phase, state.turnTimeRemaining, state.turnTimeLimit, tickTimer, timeout, timerPaused);

  // Handle cell clicks — only allow when it's our turn
  const handleCellClick = useCallback((pos: Pos) => {
    if (!isMyTurn || !isInitialized || waitingForOpponent) return;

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
  }, [isMyTurn, isInitialized, waitingForOpponent, state.phase, state.board, state.currentPlayer, state.selectedPiece, placeStone, selectPiece, moveTo, deselect, broadcastPlacement]);

  const handleWallClick = useCallback((wall: WallAction) => {
    if (!isMyTurn || !isInitialized || waitingForOpponent) return;
    if (state.phase === 'walling') {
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
  }, [state.phase, state.selectedPiece, state.movedTo, isMyTurn, isInitialized, waitingForOpponent, buildWall, broadcastAction]);

  const handleResignClick = useCallback(() => {
    if (!state.localPlayer || isFinished) return;
    broadcastResign();
    resign(state.localPlayer);
  }, [state.localPlayer, isFinished, broadcastResign, resign]);

  // Rematch: request, accept, decline
  const handlePlayAgain = useCallback(() => {
    broadcastRematchRequest();
    setRematchState('requesting');
  }, [broadcastRematchRequest]);

  const handleAcceptRematch = useCallback(async () => {
    if (!gameRecord || !gameRecord.player_r || !gameRecord.player_b) return;
    try {
      const res = await fetch('/api/games/rematch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          player_r: gameRecord.player_r,
          player_b: gameRecord.player_b,
          board_size: gameRecord.board_size,
        }),
      });
      const data = await res.json();
      if (data.gameId) {
        broadcastRematchAccept(data.gameId);
        // Determine my color in the new game
        const myColor = data.player_r === user?.id ? 'R' : 'B';
        router.push(`/play/${data.gameId}?player=${myColor}`);
      }
    } catch {
      // Failed to create rematch
    }
  }, [gameRecord, user, broadcastRematchAccept, router]);

  const handleDeclineRematch = useCallback(() => {
    broadcastRematchDecline();
    setRematchState('idle');
    router.push('/');
  }, [broadcastRematchDecline, router]);

  const handleCancelInvite = useCallback(async () => {
    const supabase = createClient();
    await supabase.from('games').update({ status: 'abandoned' }).eq('id', gameId);
    router.push('/');
  }, [gameId, router]);

  const handleCopyLink = useCallback(() => {
    if (!gameRecord?.invite_code) return;
    const link = `${window.location.origin}/play/join/${gameRecord.invite_code}`;
    navigator.clipboard.writeText(link).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }, [gameRecord]);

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
        <Link href="/" className="text-sm text-ink-3 hover:text-ink-1 transition-colors">
          Back to game
        </Link>
      </div>
    );
  }

  // Waiting for opponent — invite game with no player_b yet
  if (waitingForOpponent && gameRecord) {
    return (
      <div className="min-h-dvh bg-surface-void flex items-center justify-center">
        <div className="max-w-sm w-full mx-auto px-6 flex flex-col gap-6 items-center text-center">
          <span className="font-serif text-accent text-5xl leading-none">囲</span>
          <h1 className="text-[28px] leading-[36px] font-serif font-medium text-ink-1">Waiting for opponent</h1>
          <p className="text-[15px] leading-[23px] text-ink-2">
            Share the invite link. Your opponent joins in one click.
          </p>

          <button
            onClick={handleCopyLink}
            className="flex items-center justify-center gap-2 w-full px-5 py-3 rounded-xl bg-accent text-surface-void font-bold text-[15px] hover:brightness-110 shadow-lg shadow-accent/20 transition-all cursor-pointer active:scale-95"
          >
            {copied ? <Check size={18} /> : <Copy size={18} />}
            {copied ? 'Link copied' : 'Copy invite link'}
          </button>

          <div className="flex items-center gap-2 text-ink-3 animate-pulse">
            <div className="w-2 h-2 rounded-full bg-accent-dim" />
            <span className="text-[13px] leading-[20px]">Listening for opponent...</span>
          </div>

          <button
            onClick={handleCancelInvite}
            className="text-[13px] leading-[20px] text-ink-4 hover:text-ink-2 transition-colors cursor-pointer"
          >
            Cancel and go back
          </button>
        </div>
      </div>
    );
  }

  // Shared rematch/game-over UI block
  const rematchBlock = (
    <>
      {rematchState === 'requesting' && (
        <div className="px-4 py-3 rounded-xl bg-surface-base border border-ink-rule text-center animate-pulse">
          <span className="text-[13px] leading-[20px] text-ink-2">Waiting for opponent...</span>
        </div>
      )}
      {rematchState === 'declined' && (
        <div className="flex flex-col gap-2 px-4 py-3 rounded-xl bg-surface-base border border-ink-rule text-center">
          <span className="text-[13px] leading-[20px] text-ink-2">Opponent declined.</span>
          <button onClick={() => router.push('/')} className="text-[13px] text-accent hover:text-accent-dim transition-colors cursor-pointer">
            Back to lobby
          </button>
        </div>
      )}
      {rematchState === 'received' && (
        <div className="flex flex-col gap-3 px-4 py-4 rounded-xl bg-surface-base border border-accent-dim/40 text-center">
          <span className="text-[15px] leading-[23px] text-ink-1 font-medium">Opponent wants a rematch</span>
          <div className="flex gap-2">
            <button
              onClick={handleAcceptRematch}
              className="flex-1 px-4 py-2 rounded-lg text-sm font-bold bg-accent text-surface-void hover:brightness-110 transition-all cursor-pointer"
            >
              Accept
            </button>
            <button
              onClick={handleDeclineRematch}
              className="flex-1 px-4 py-2 rounded-lg text-sm font-medium text-ink-3 bg-surface-raised border border-ink-rule hover:text-ink-1 transition-colors cursor-pointer"
            >
              Decline
            </button>
          </div>
        </div>
      )}
    </>
  );

  // Connection status indicator
  const connectionIndicator = (
    <div className="flex items-center gap-1.5">
      {connectionStatus === 'connected' ? (
        <Wifi size={12} className="text-sem-win" />
      ) : (
        <WifiOff size={12} className="text-sem-error" />
      )}
      <span className={`w-2 h-2 rounded-full ${opponentOnline ? 'bg-sem-win' : 'bg-ink-4'}`} />
    </div>
  );

  // Phase banner
  const phaseBanner = !isFinished && (
    <div className="flex items-center gap-3 px-5 py-2.5 bg-surface-sunken border border-ink-rule rounded-md">
      <span className="w-2 h-2 rounded-full bg-accent shadow-[0_0_8px_var(--accent)]" />
      <span className="font-serif font-medium text-ink-1">
        {state.phase === 'placing' ? 'Placement phase' : isMyTurn ? 'Your move' : "Opponent's move"}
      </span>
    </div>
  );

  return (
    <div className="min-h-dvh min-w-0 bg-surface-base transition-colors flex flex-col relative overflow-hidden">
      {/* Background flourish — faded 囲 kanji */}
      <span aria-hidden className="absolute bottom-[-40px] right-[-20px] text-[240px] font-serif text-surface-raised leading-none pointer-events-none select-none opacity-60 z-0">囲</span>

      <TimerBar
        turnTimeRemaining={state.turnTimeRemaining}
        turnTimeLimit={state.turnTimeLimit}
        currentPlayer={state.currentPlayer}
        phase={state.phase}
      />

      {isWide ? (
        /* ── Desktop: three-column layout ── */
        <div className="flex-1 flex min-h-0 relative z-10">
          {/* Left — Player HUD */}
          <div className="w-60 shrink-0 flex flex-col m-4 gap-3">
            <div className="flex items-center justify-between">
              <Link href="/" className="flex items-center gap-2">
                <span className="font-serif text-accent text-2xl leading-none">囲</span>
                <div className="flex flex-col">
                  <span className="font-serif text-ink-1 text-lg font-medium tracking-tight leading-tight">Kakomi</span>
                  <span className="text-[10px] text-ink-3 tracking-wide">Wall Go, online.</span>
                </div>
              </Link>
              {connectionIndicator}
            </div>

            <span className="font-mono text-[11px] tracking-[0.14em] uppercase text-ink-3">Players · {state.players.length}</span>
            <InfoPanel state={state} isAIThinking={false} />

            <div className="flex-1" />

            {!isFinished && (
              <button
                onClick={handleResignClick}
                className="flex items-center gap-2.5 text-left px-3 py-2.5 text-sm text-ink-4 hover:text-sem-error transition-colors cursor-pointer rounded-lg hover:bg-surface-raised"
              >
                <Flag size={16} className="opacity-60" /> Resign
              </button>
            )}
            <Link
              href="/"
              className="flex items-center gap-2.5 text-left px-3 py-2.5 text-sm text-ink-4 hover:text-ink-2 transition-colors rounded-lg hover:bg-surface-raised"
            >
              <ArrowLeft size={16} className="opacity-60" /> Back to lobby
            </Link>
          </div>

          {/* Center — Board */}
          <div className="flex-1 flex flex-col items-center justify-center min-w-0 p-4">
            {phaseBanner && <div className="mb-4">{phaseBanner}</div>}
            <Board state={state} onCellClick={handleCellClick} onWallClick={handleWallClick} />
          </div>

          {/* Right — Info panel / Game over */}
          <div className="w-72 shrink-0 flex flex-col gap-3 m-4">
            {isFinished ? (
              <>
                <GameOverPanel state={state} onPlayAgain={handlePlayAgain} />
                {rematchBlock}
              </>
            ) : (
              <>
                {state.turnTimeLimit > 0 && (
                  <div className="bg-surface-raised rounded-xl border border-ink-rule p-4">
                    <span className="font-mono text-[11px] tracking-[0.14em] uppercase text-ink-3">Your time</span>
                    <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-ink-1">
                      {Math.floor(state.turnTimeRemaining / 60).toString().padStart(2, '0')}:{(state.turnTimeRemaining % 60).toString().padStart(2, '0')}
                    </div>
                    <div className="mt-3 h-1 bg-surface-sunken rounded-full overflow-hidden">
                      <div
                        className="h-full bg-accent transition-all duration-1000 ease-linear rounded-full"
                        style={{ width: `${Math.max(0, (state.turnTimeRemaining / state.turnTimeLimit) * 100)}%` }}
                      />
                    </div>
                  </div>
                )}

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
      ) : (
        /* ── Mobile: stacked layout ── */
        <>
          <div className="flex-1 flex flex-col items-center gap-3 px-4 pt-3 pb-24 overflow-y-auto relative z-10">
            {/* Top bar: connection + phase */}
            <div className="w-full flex items-center justify-between">
              {connectionIndicator}
              {phaseBanner}
              {!isFinished ? (
                <button
                  onClick={handleResignClick}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-ink-4 hover:text-sem-error transition-colors cursor-pointer rounded-lg"
                >
                  <Flag size={12} /> Resign
                </button>
              ) : <div />}
            </div>

            {/* Timer (compact) */}
            {!isFinished && state.turnTimeLimit > 0 && (
              <div className="w-full flex items-center gap-3 px-4 py-2.5 bg-surface-raised rounded-xl border border-ink-rule">
                <span className={`text-sm font-medium ${isMyTurn ? 'text-accent' : 'text-ink-4'}`}>
                  {isMyTurn ? 'Your turn' : "Opponent's turn"}
                </span>
                <div className="flex-1" />
                <span className="font-mono text-lg font-bold tabular-nums text-ink-1">
                  {Math.floor(state.turnTimeRemaining / 60).toString().padStart(2, '0')}:{(state.turnTimeRemaining % 60).toString().padStart(2, '0')}
                </span>
              </div>
            )}

            <Board state={state} onCellClick={handleCellClick} onWallClick={handleWallClick} />

            <div className="w-full max-w-md flex flex-col gap-3">
              <InfoPanel state={state} isAIThinking={false} />
              {isFinished && (
                <>
                  <GameOverPanel state={state} onPlayAgain={handlePlayAgain} />
                  {rematchBlock}
                </>
              )}
            </div>
          </div>

          <MobileNav />
        </>
      )}

      <LowTimeGlow
        turnTimeRemaining={state.turnTimeRemaining}
        turnTimeLimit={state.turnTimeLimit}
        currentPlayer={state.currentPlayer}
        phase={state.phase}
      />

      {/* Opponent left modal */}
      {opponentLeftModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-surface-raised rounded-2xl border border-ink-rule p-7 max-w-sm w-full mx-4 flex flex-col gap-4 items-center text-center animate-fade-in">
            <h2 className="text-xl font-serif font-medium text-ink-1">Opponent left</h2>
            <p className="text-[15px] leading-[23px] text-ink-2">Your opponent has left the match.</p>
            <button
              onClick={() => router.push('/')}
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
