import { useEffect, useState, useCallback, useRef, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { useParams } from 'react-router-dom';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useGameStore, GameStoreProvider } from '@/store/GameStoreProvider';
import { useMultiplayerSync } from '@/hooks/useMultiplayerSync';
import { useGameRecorder } from '@/hooks/useGameRecorder';
import { Game } from '@/components/Game';
import { Spinner } from '@/components/Spinner';
import { ScreenHead } from '@/components/brand/ScreenHead';
import { PillButton } from '@/components/brand/PillButton';
import { TextButton } from '@/components/brand/TextLink';
import { DotLoader } from '@/components/brand/DotLoader';
import type { GameRecord } from '@/lib/supabase/types';
import type { Pos, PlayerColor, Handicaps, PlayerAction } from '@/lib/types';
import { trackEvent } from '@/lib/clarity';
import { apiFetch } from '../lib/api';
import { shareOrigin } from '../lib/native';

// Helper: get filled players from a game record
function getFilledPlayers(record: GameRecord): { color: PlayerColor; userId: string }[] {
  const slots: { color: PlayerColor; userId: string }[] = [];
  if (record.player_r) slots.push({ color: 'R', userId: record.player_r });
  if (record.player_b) slots.push({ color: 'B', userId: record.player_b });
  if (record.player_g) slots.push({ color: 'G', userId: record.player_g });
  if (record.player_y) slots.push({ color: 'Y', userId: record.player_y });
  return slots;
}

function isGameFull(record: GameRecord): boolean {
  return getFilledPlayers(record).length >= record.player_count;
}

export function PlayGame() {
  const { gameId } = useParams<{ gameId: string }>();

  if (!gameId) {
    return (
      <div className="min-h-dvh bg-paper flex items-center justify-center">
        <p className="type-body text-coral-deep">No game specified</p>
      </div>
    );
  }

  return (
    <GameStoreProvider>
      <Suspense>
        <OnlineGameInner gameId={gameId} />
      </Suspense>
    </GameStoreProvider>
  );
}

function OnlineGameInner({ gameId }: { gameId: string }) {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [gameRecord, setGameRecord] = useState<GameRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [waitingForOpponent, setWaitingForOpponent] = useState(false);
  const [copied, setCopied] = useState(false);
  const [rematchState, setRematchState] = useState<'idle' | 'requesting' | 'received' | 'declined'>('idle');
  const [playerLeftModal, setPlayerLeftModal] = useState<PlayerColor | null>(null);
  const [rematchAccepted, setRematchAccepted] = useState<Set<PlayerColor>>(new Set());
  // Track whether this client initiated the rematch (only the initiator creates the game for 3+ players)
  const isRematchRequesterRef = useRef(false);
  const hasCreatedRematchRef = useRef(false);

  const {
    state,
    setOnlineGame,
    remoteAction,
    remotePlace,
    resign,
  } = useGameStore();

  const { recordMove } = useGameRecorder(state);

  // Redirect unauthenticated users to login rather than showing an infinite spinner
  useEffect(() => {
    if (!authLoading && !user) {
      router.replace(`/login?redirect=/play/${encodeURIComponent(gameId)}`);
    }
  }, [authLoading, user, router, gameId]);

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
        if (record.invite_code && !isGameFull(record)) {
          setWaitingForOpponent(true);
          setLoading(false);
        }
        // Don't set loading=false here for full games — wait for state initialization
      });
  }, [gameId]);

  // Listen for opponents joining
  useEffect(() => {
    if (!waitingForOpponent) return;
    const supabase = createClient();

    const channel = supabase
      .channel(`invite-wait-${gameId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'games', filter: `id=eq.${gameId}` },
        (payload: { new: Record<string, unknown> }) => {
          const updated = payload.new as unknown as GameRecord;
          setGameRecord(updated);
          if (isGameFull(updated)) setWaitingForOpponent(false);
        },
      )
      .subscribe();

    const poll = setInterval(() => {
      supabase.from('games').select('*').eq('id', gameId).single()
        .then(({ data }: { data: unknown }) => {
          const record = data as GameRecord | null;
          if (record) {
            setGameRecord(record);
            if (isGameFull(record)) setWaitingForOpponent(false);
          }
        });
    }, 3000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(poll);
    };
  }, [waitingForOpponent, gameId]);

  // Initialize game state once all players joined
  useEffect(() => {
    if (!gameRecord || !user) return;
    if (!isGameFull(gameRecord)) return;
    if (state.gameId === gameId) return;

    // Cancellation flag: if gameRecord updates while the async profile fetch is in-flight,
    // React re-runs this effect. The previous async chain must not call setOnlineGame
    // a second time (which would reset game state and drop any already-received moves).
    let cancelled = false;

    const filledPlayers = getFilledPlayers(gameRecord);
    const playerIds = filledPlayers.map(p => p.userId);

    const mySlot = filledPlayers.find(p => p.userId === user.id);
    if (!mySlot) {
      queueMicrotask(() => { setError('You are not a player in this game'); setLoading(false); });
      return;
    }
    const localPlayer: PlayerColor = mySlot.color;

    const handicaps: Handicaps = {};
    if (gameRecord.handicaps) {
      for (const [k, v] of Object.entries(gameRecord.handicaps)) {
        handicaps[k as PlayerColor] = v as number;
      }
    }

    const players: PlayerColor[] = filledPlayers.map(p => p.color);

    const supabase = createClient();
    supabase
      .from('profiles')
      .select('id, display_name, username, avatar_seed')
      .in('id', playerIds)
      .then(({ data, error: profileError }: { data: { id: string; display_name: string | null; username: string; avatar_seed: number }[] | null; error: unknown }) => {
        if (cancelled) return;
        if (profileError) {
          console.warn('Failed to fetch player profiles:', profileError);
        }

        const identities: Partial<Record<PlayerColor, { name: string; seed: number }>> = {};
        if (data) {
          for (const profile of data) {
            const slot = filledPlayers.find(p => p.userId === profile.id);
            if (slot) {
              identities[slot.color] = {
                name: profile.display_name || profile.username,
                seed: profile.avatar_seed,
              };
            }
          }
        }

        setOnlineGame(gameId, localPlayer, gameRecord.board_size, gameRecord.time_limit, players, handicaps,
          Object.keys(identities).length > 0 ? identities : undefined);
        trackEvent('game_start_online');
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        // Even if profile fetch completely fails, still initialize the game
        setOnlineGame(gameId, localPlayer, gameRecord.board_size, gameRecord.time_limit, players, handicaps);
        trackEvent('game_start_online');
        setLoading(false);
      });

    return () => { cancelled = true; };
  }, [gameRecord, user, gameId, state.gameId, setOnlineGame]);

  // Multiplayer sync callbacks
  const handleRemoteAction = useCallback((action: PlayerAction) => remoteAction(action), [remoteAction]);
  const handleRemotePlace = useCallback((pos: Pos) => remotePlace(pos), [remotePlace]);
  const handleResignRemote = useCallback((player: PlayerColor) => resign(player), [resign]);
  const handleRecordMove = useCallback((move: import('@/lib/supabase/types').SerializedMove) => recordMove(move), [recordMove]);

  const handleRematchRequest = useCallback(() => setRematchState('received'), []);
  const handleRematchAccept = useCallback((newGameId: string, fromPlayer: PlayerColor) => {
    if (newGameId === 'pending') {
      // Track this player's acceptance so the gate check can see it
      setRematchAccepted(prev => new Set([...prev, fromPlayer]));
      return;
    }
    router.push(`/play/${newGameId}`);
  }, [router]);
  const handleRematchDecline = useCallback(() => setRematchState('declined'), []);
  const handlePlayerLeft = useCallback((player: PlayerColor) => {
    // Don't show the modal if the game is already over — it's irrelevant
    if (state.phase !== 'finished') setPlayerLeftModal(player);
  }, [state.phase]);

  // If a rematch request is pending for too long (requester disconnected, network failure),
  // reset to idle so players aren't stuck waiting indefinitely.
  useEffect(() => {
    if (rematchState !== 'requesting') return;
    const id = setTimeout(() => setRematchState('idle'), 60_000);
    return () => clearTimeout(id);
  }, [rematchState]);

  // Only start multiplayer sync once game state is fully initialized
  const multiplayerReady = !!state.localPlayer && state.gameId === gameId;

  const {
    connectionStatus,
    playersOnline,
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
    enabled: multiplayerReady,
    state,
    gameStartedAt: gameRecord ? new Date(gameRecord.created_at).getTime() : undefined,
    onRemoteAction: handleRemoteAction,
    onRemotePlace: handleRemotePlace,
    onResign: handleResignRemote,
    onRecordMove: handleRecordMove,
    onRematchRequest: handleRematchRequest,
    onRematchAccept: handleRematchAccept,
    onRematchDecline: handleRematchDecline,
    onPlayerLeft: handlePlayerLeft,
  });

  // Broadcast 'left' on tab close
  useEffect(() => {
    const handler = () => broadcastLeft();
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [broadcastLeft]);

  const isMyTurn = state.currentPlayer === state.localPlayer;
  const isFinished = state.phase === 'finished';

  // Resign handler for Game component
  const handleResignClick = useCallback(() => {
    if (!state.localPlayer || isFinished) return;
    broadcastResign();
    resign(state.localPlayer);
  }, [state.localPlayer, isFinished, broadcastResign, resign]);

  // Rematch handlers
  const handlePlayAgain = useCallback(() => {
    if (state.players.length > 2) {
      // Mark this client as the game creator for 3+ player rematches.
      // Other players just signal acceptance; only the requester calls the API.
      isRematchRequesterRef.current = true;
      hasCreatedRematchRef.current = false;
      // Signal own acceptance so others can track the gate
      broadcastRematchAccept('pending');
    }
    broadcastRematchRequest();
    setRematchState('requesting');
  }, [broadcastRematchRequest, broadcastRematchAccept, state.players.length]);

  const handleAcceptRematch = useCallback(async () => {
    if (!gameRecord) return;
    const filledPlayers = getFilledPlayers(gameRecord);

    if (filledPlayers.length > 2) {
      // 3+ player: non-requesters just signal acceptance and wait.
      // The requester (who called handlePlayAgain) will create the game via the useEffect below.
      broadcastRematchAccept('pending'); // fire-and-forget — no navigation follows
      setRematchState('requesting');
      return;
    }

    // 2-player: the accepter creates the game directly
    try {
      const res = await apiFetch('/api/games/rematch', {
        method: 'POST',
        body: JSON.stringify({
          player_r: gameRecord.player_r,
          player_b: gameRecord.player_b,
          player_g: gameRecord.player_g,
          player_y: gameRecord.player_y,
          board_size: gameRecord.board_size,
        }),
      });
      const data = await res.json();
      if (data.gameId) {
        // Wait for the broadcast to be delivered before navigating. Without this,
        // the channel may close (during page unload) before Supabase processes the
        // send, leaving the requester stuck in 'requesting' state indefinitely.
        await Promise.race([
          broadcastRematchAccept(data.gameId),
          new Promise<void>(r => setTimeout(r, 300)),
        ]);
        router.push(`/play/${data.gameId}`);
      }
    } catch {
      // Failed to create rematch
    }
  }, [gameRecord, broadcastRematchAccept, router]);

  // For 3+ player rematches: the requester creates the game when all others have accepted.
  // This prevents multiple players from simultaneously calling the API and creating duplicate games.
  useEffect(() => {
    if (!isRematchRequesterRef.current) return;
    if (rematchState !== 'requesting') return;
    if (!gameRecord) return;
    const filledPlayers = getFilledPlayers(gameRecord);
    if (filledPlayers.length <= 2) return;
    if (hasCreatedRematchRef.current) return;

    const otherPlayers = filledPlayers.filter(p => p.color !== state.localPlayer);
    if (!otherPlayers.every(p => rematchAccepted.has(p.color))) return;

    hasCreatedRematchRef.current = true;

    apiFetch('/api/games/rematch', {
      method: 'POST',
      body: JSON.stringify({
        player_r: gameRecord.player_r,
        player_b: gameRecord.player_b,
        player_g: gameRecord.player_g,
        player_y: gameRecord.player_y,
        board_size: gameRecord.board_size,
      }),
    })
      .then(res => res.json())
      .then(async (data) => {
        if (data.gameId) {
          // Await broadcast delivery before navigating (same reason as 2-player accept)
          await Promise.race([
            broadcastRematchAccept(data.gameId),
            new Promise<void>(r => setTimeout(r, 300)),
          ]);
          router.push(`/play/${data.gameId}`);
        } else {
          hasCreatedRematchRef.current = false; // reset so user can retry
        }
      })
      .catch(() => {
        hasCreatedRematchRef.current = false;
      });
  }, [rematchState, rematchAccepted, gameRecord, state.localPlayer, broadcastRematchAccept, router]);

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
    const link = `${shareOrigin()}/play/join/${gameRecord.invite_code}`;
    navigator.clipboard.writeText(link).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }, [gameRecord]);

  // Broadcast callbacks for Game component
  const handleBroadcastPlacement = useCallback((pos: Pos) => {
    broadcastPlacement(pos);
  }, [broadcastPlacement]);

  const handleBroadcastAction = useCallback((action: PlayerAction) => {
    broadcastAction(action);
  }, [broadcastAction]);

  // ── Pre-game states ──

  if (loading) {
    return (
      <div className="min-h-dvh bg-paper flex items-center justify-center">
        <Spinner />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-dvh bg-paper flex flex-col items-center justify-center gap-4 px-6">
        <p className="type-body text-ink">{error}</p>
        <Link href="/" className="text-link type-label text-faded hover:text-ink transition-colors">back to the lobby</Link>
      </div>
    );
  }

  // Waiting for players
  if (waitingForOpponent && gameRecord) {
    const filled = getFilledPlayers(gameRecord);
    const needed = gameRecord.player_count - filled.length;
    const isMultiplayer = gameRecord.player_count > 2;

    return (
      <div className="min-h-dvh bg-paper flex items-center justify-center">
        <div className="max-w-sm w-full mx-auto px-6 flex flex-col gap-5">
          <ScreenHead eyebrow="Online match">
            {isMultiplayer ? `Waiting for ${needed} more` : 'Waiting for your opponent'}
          </ScreenHead>

          {/* One seat, one dot: filled seats in blue, empty seats hollow */}
          <div className="flex gap-2" aria-label={`${filled.length} of ${gameRecord.player_count} players joined`}>
            {Array.from({ length: gameRecord.player_count }).map((_, i) => (
              i < filled.length
                ? <span key={i} className="w-[9px] h-[9px] rounded-full bg-prime animate-dot-pop" />
                : <span key={i} className="w-2 h-2 rounded-full border-[1.5px] border-faint" />
            ))}
          </div>

          <p className="type-body text-faded">
            Share the invite link. {isMultiplayer ? 'Players join' : 'Your opponent joins'} in one click.
          </p>

          <div>
            <PillButton small onClick={handleCopyLink}>
              {copied ? 'Link copied' : 'Copy the invite link'}
            </PillButton>
          </div>

          <div className="flex items-center gap-3">
            <DotLoader label="Waiting" />
            <span className="type-label text-faded">
              {isMultiplayer ? `${filled.length} of ${gameRecord.player_count} joined.` : 'Listening for your opponent.'}
            </span>
          </div>

          <div>
            <TextButton onClick={handleCancelInvite} className="text-faded hover:text-ink" arrow="back">
              cancel and go back
            </TextButton>
          </div>
        </div>
      </div>
    );
  }

  // ── Rematch block ──

  const rematchBlock = (
    <>
      {rematchState === 'requesting' && (
        <div className="flex items-center gap-3 pt-4 border-t border-hair">
          <DotLoader label="Waiting" />
          <span className="type-label text-faded">
            {state.players.length > 2
              ? `Waiting for the others, ${rematchAccepted.size} of ${state.players.length - 1}.`
              : 'Waiting for your opponent.'}
          </span>
        </div>
      )}
      {rematchState === 'declined' && (
        <div className="flex flex-col items-start gap-2.5 pt-4 border-t border-hair">
          <span className="type-label text-faded">No rematch this time.</span>
          <TextButton onClick={() => router.push('/')} arrow="back">back to the lobby</TextButton>
        </div>
      )}
      {rematchState === 'received' && (
        <div className="flex flex-col items-start gap-3 pt-4 border-t border-hair">
          <span className="type-title text-ink">A rematch?</span>
          <div className="flex items-center gap-5">
            <TextButton onClick={handleAcceptRematch} arrow="forward">accept</TextButton>
            <TextButton onClick={handleDeclineRematch} className="text-faded hover:text-ink">decline</TextButton>
          </div>
        </div>
      )}
    </>
  );

  // ── Render unified Game component ──

  return (
    <Game
      online={{
        connectionStatus,
        playersOnline,
        onResign: handleResignClick,
        onPlayAgain: handlePlayAgain,
        onBroadcastPlacement: handleBroadcastPlacement,
        onBroadcastAction: handleBroadcastAction,
        isMyTurn,
        rematchBlock,
        playerLeftModal,
        onDismissPlayerLeft: () => router.push('/'),
      }}
    />
  );
}
