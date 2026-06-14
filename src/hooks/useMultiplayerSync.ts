'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { apiFetch } from '@/lib/api';
import { gameChannelName, type GameMessage } from '@/lib/multiplayer/channel';
import { deserializeAction, serializeAction, serializePlacement, serializeResign } from '@/lib/multiplayer/serialization';
import type { GameState, PlayerAction, PlayerColor, Pos } from '@/lib/types';
import type { RealtimeChannel } from '@supabase/supabase-js';

interface MultiplayerSyncProps {
  gameId: string;
  localPlayer: PlayerColor;
  enabled: boolean;
  state: GameState;
  /** DB-authoritative game creation timestamp — used as the baseline for move timestamps
   *  so that all players record times relative to the same reference point. */
  gameStartedAt?: number;
  onRemoteAction: (action: PlayerAction) => void;
  onRemotePlace: (pos: Pos) => void;
  onResign: (player: PlayerColor) => void;
  onRecordMove: (move: import('@/lib/supabase/types').SerializedMove) => void;
  onRematchRequest?: () => void;
  onRematchAccept?: (newGameId: string, fromPlayer: PlayerColor) => void;
  onRematchDecline?: () => void;
  onPlayerLeft?: (player: PlayerColor) => void;
}

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';

export function useMultiplayerSync({
  gameId,
  localPlayer,
  enabled,
  state,
  gameStartedAt,
  onRemoteAction,
  onRemotePlace,
  onResign,
  onRecordMove,
  onRematchRequest,
  onRematchAccept,
  onRematchDecline,
  onPlayerLeft,
}: MultiplayerSyncProps) {
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');
  const [playersOnline, setPlayersOnline] = useState<Set<PlayerColor>>(new Set());
  const channelRef = useRef<RealtimeChannel | null>(null);

  // Use DB-authoritative start time so timestamps in SerializedMove are comparable
  // across all players. Falls back to local Date.now() until the DB value arrives.
  const gameStartTime = useRef(gameStartedAt ?? Date.now());
  useEffect(() => {
    if (gameStartedAt !== undefined) {
      gameStartTime.current = gameStartedAt;
    }
  }, [gameStartedAt]);

  // Sequence tracking: per-sender receive counters (each player independently counts from 0)
  const sendSeq = useRef(0);
  const lastReceivedSeqMap = useRef<Map<PlayerColor, number>>(new Map());

  // Per-sender buffer for out-of-order messages
  const messageBufferMap = useRef<Map<PlayerColor, Map<number, GameMessage>>>(new Map());

  // Guard against concurrent recoverFromDB calls (e.g. reconnect + periodic poll overlap)
  const isRecoveringRef = useRef(false);

  // Grace-period timers for presence-based player-left detection.
  // Stored outside setPlayersOnline to avoid side effects in the state-setter callback.
  const playerLeaveTimers = useRef<Map<PlayerColor, ReturnType<typeof setTimeout>>>(new Map());
  // Tracks the previous presence snapshot so we can diff without touching React state.
  const prevPlayersOnlineRef = useRef<Set<PlayerColor>>(new Set());

  // Stable refs for callbacks so channel listener doesn't go stale
  const onRemoteActionRef = useRef(onRemoteAction);
  const onRemotePlaceRef = useRef(onRemotePlace);
  const onResignRef = useRef(onResign);
  onRemoteActionRef.current = onRemoteAction;
  onRemotePlaceRef.current = onRemotePlace;
  onResignRef.current = onResign;

  const onRematchRequestRef = useRef(onRematchRequest);
  const onRematchAcceptRef = useRef(onRematchAccept);
  const onRematchDeclineRef = useRef(onRematchDecline);
  const onPlayerLeftRef = useRef(onPlayerLeft);
  onRematchRequestRef.current = onRematchRequest;
  onRematchAcceptRef.current = onRematchAccept;
  onRematchDeclineRef.current = onRematchDecline;
  onPlayerLeftRef.current = onPlayerLeft;

  // Process a message that's confirmed in-order
  const processMessage = useCallback((msg: GameMessage) => {
    switch (msg.type) {
      case 'action':
        if (msg.player !== localPlayer) {
          onRemoteActionRef.current(deserializeAction(msg.move));
        }
        break;
      case 'placement':
        if (msg.player !== localPlayer) {
          onRemotePlaceRef.current({ x: msg.pos[0], y: msg.pos[1] });
        }
        break;
      case 'resign':
        if (msg.player !== localPlayer) {
          onResignRef.current(msg.player);
        }
        break;
    }
  }, [localPlayer]);

  // Flush any buffered messages for a given sender that are now in-order
  const flushBufferForSender = useCallback((sender: PlayerColor) => {
    const buffer = messageBufferMap.current.get(sender);
    if (!buffer) return;
    let lastSeq = lastReceivedSeqMap.current.get(sender) ?? -1;
    while (buffer.has(lastSeq + 1)) {
      const msg = buffer.get(lastSeq + 1)!;
      buffer.delete(lastSeq + 1);
      lastSeq++;
      processMessage(msg);
    }
    lastReceivedSeqMap.current.set(sender, lastSeq);
    // Remove stale entries (seq ≤ lastSeq) that accumulate when recoverFromDB advances
    // lastSeq past buffered entries without processing them (they were replayed by recovery).
    for (const key of [...buffer.keys()]) {
      if (key <= lastSeq) buffer.delete(key);
    }
    if (buffer.size === 0) messageBufferMap.current.delete(sender);
  }, [processMessage]);

  // Handle an incoming message with sequence validation
  const handleIncoming = useCallback((msg: GameMessage) => {
    // Non-sequenced messages (no seq number)
    if (msg.type === 'rematch_request') {
      if (msg.player !== localPlayer) onRematchRequestRef.current?.();
      return;
    }
    if (msg.type === 'rematch_accept') {
      if (msg.player !== localPlayer) onRematchAcceptRef.current?.(msg.gameId, msg.player);
      return;
    }
    if (msg.type === 'rematch_decline') {
      if (msg.player !== localPlayer) onRematchDeclineRef.current?.();
      return;
    }
    if (msg.type === 'left') {
      if (msg.player !== localPlayer && !notifiedLeftRef.current.has(msg.player as PlayerColor)) {
        notifiedLeftRef.current.add(msg.player as PlayerColor);
        // Cancel any pending grace-period timer — this is an explicit departure
        const timer = playerLeaveTimers.current.get(msg.player as PlayerColor);
        if (timer !== undefined) {
          clearTimeout(timer);
          playerLeaveTimers.current.delete(msg.player as PlayerColor);
        }
        onPlayerLeftRef.current?.(msg.player as PlayerColor);
      }
      return;
    }

    const seq = 'seq' in msg ? msg.seq : -1;
    if (seq < 0) return;

    // All sequenced messages carry a player field — track per sender
    const sender = msg.player;
    const lastSeq = lastReceivedSeqMap.current.get(sender) ?? -1;

    // Already processed — deduplicate (e.g. reconnect replay)
    if (seq <= lastSeq) return;

    // Next expected — process immediately
    if (seq === lastSeq + 1) {
      lastReceivedSeqMap.current.set(sender, seq);
      processMessage(msg);
      flushBufferForSender(sender);
    } else {
      // Out-of-order — buffer for this sender
      if (!messageBufferMap.current.has(sender)) {
        messageBufferMap.current.set(sender, new Map());
      }
      messageBufferMap.current.get(sender)!.set(seq, msg);
    }
  }, [processMessage, flushBufferForSender, localPlayer]);

  // Recover missed moves from DB on reconnect or periodic poll
  const recoverFromDB = useCallback(async () => {
    if (isRecoveringRef.current) return;
    isRecoveringRef.current = true;
    try {
      const supabase = createClient();
      const { data } = await supabase
        .from('games')
        .select('moves')
        .eq('id', gameId)
        .single();

      if (!data?.moves) return;

      const moves = data.moves as import('@/lib/supabase/types').SerializedMove[];
      // Sort per-sender by turn before processing. Concurrent async HTTP writes for
      // sequential moves can arrive at Postgres out of order; without this sort, recovery
      // would advance lastSeq past the earlier move, skipping it permanently.
      const sorted = [...moves].sort((a, b) =>
        a.player === b.player ? a.turn - b.turn : 0
      );

      // Replay any moves we haven't seen yet (per-sender deduplication)
      for (const move of sorted) {
        if (move.player === localPlayer) continue; // skip our own moves
        const sender = move.player as PlayerColor;
        const senderLastSeq = lastReceivedSeqMap.current.get(sender) ?? -1;
        if (move.turn <= senderLastSeq) continue;

        lastReceivedSeqMap.current.set(sender, move.turn);

        // Resign moves are stored with wall.side==='resign'.
        const isResign = move.wall.side === 'resign';
        // Placement moves are stored with from===to and side==='none'.
        const isPlacement =
          !isResign &&
          move.from[0] === move.to[0] &&
          move.from[1] === move.to[1] &&
          move.wall.side === 'none';

        if (isResign) {
          onResignRef.current(sender);
        } else if (isPlacement) {
          onRemotePlaceRef.current({ x: move.from[0], y: move.from[1] });
        } else {
          onRemoteActionRef.current(deserializeAction(move));
        }
      }

      // Flush any messages that arrived out-of-order during the async DB fetch
      const sendersProcessed = new Set(sorted.map(m => m.player as PlayerColor));
      for (const sender of sendersProcessed) {
        if (sender !== localPlayer) flushBufferForSender(sender);
      }
    } finally {
      isRecoveringRef.current = false;
    }
  }, [gameId, localPlayer, flushBufferForSender]);

  // Deduplicate player-left notifications (presence sync + broadcast can both fire)
  const notifiedLeftRef = useRef<Set<PlayerColor>>(new Set());

  // Track whether the component is actually unmounting vs just re-running the effect
  const unmountingRef = useRef(false);
  useEffect(() => {
    return () => { unmountingRef.current = true; };
  }, []);

  useEffect(() => {
    if (!enabled) {
      setConnectionStatus('connecting');
      return;
    }

    const supabase = createClient();
    const channel = supabase.channel(gameChannelName(gameId), {
      config: { presence: { key: localPlayer } },
    });

    channel
      .on('broadcast', { event: 'game_message' }, ({ payload }: { payload: GameMessage }) => {
        handleIncoming(payload);
      })
      .on('presence', { event: 'sync' }, () => {
        const presenceState = channel.presenceState();
        const onlineNow = new Set(Object.keys(presenceState) as PlayerColor[]);
        onlineNow.delete(localPlayer);

        const prev = prevPlayersOnlineRef.current;

        // Cancel leave timers for players who have come back online
        for (const p of onlineNow) {
          const timer = playerLeaveTimers.current.get(p);
          if (timer !== undefined) {
            clearTimeout(timer);
            playerLeaveTimers.current.delete(p);
          }
        }

        // Start a 4-second grace-period timer for each newly-absent player.
        // This prevents false "player left" modals for brief network hiccups or
        // mobile backgrounding events that temporarily drop the presence heartbeat.
        for (const p of prev) {
          if (!onlineNow.has(p) && !notifiedLeftRef.current.has(p) && !playerLeaveTimers.current.has(p)) {
            const timer = setTimeout(() => {
              playerLeaveTimers.current.delete(p);
              if (!notifiedLeftRef.current.has(p)) {
                notifiedLeftRef.current.add(p);
                onPlayerLeftRef.current?.(p);
              }
            }, 4000);
            playerLeaveTimers.current.set(p, timer);
          }
        }

        prevPlayersOnlineRef.current = onlineNow;
        setPlayersOnline(onlineNow);
      })
      .subscribe(async (status: string) => {
        if (status === 'SUBSCRIBED') {
          setConnectionStatus('connected');
          notifiedLeftRef.current = new Set();
          // Reset presence diff baseline and clear any stale leave timers from
          // the previous subscription so reconnects start clean.
          prevPlayersOnlineRef.current = new Set();
          for (const timer of playerLeaveTimers.current.values()) {
            clearTimeout(timer);
          }
          playerLeaveTimers.current.clear();
          await channel.track({ player: localPlayer, online_at: new Date().toISOString() });
          // On reconnect, recover any moves we may have missed
          await recoverFromDB();
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
          setConnectionStatus('disconnected');
        }
      });

    channelRef.current = channel;

    // Periodic fallback sync — catches moves dropped on "connected but lossy" connections
    // where the WebSocket stays SUBSCRIBED but messages are silently lost.
    const pollId = setInterval(() => recoverFromDB(), 5000);

    return () => {
      clearInterval(pollId);
      // Clear grace-period timers so they can't fire after the channel is torn down
      for (const timer of playerLeaveTimers.current.values()) {
        clearTimeout(timer);
      }
      playerLeaveTimers.current.clear();
      prevPlayersOnlineRef.current = new Set();
      // Only broadcast 'left' on actual unmount (navigation away), not on
      // effect re-runs from dependency changes during initialization
      if (unmountingRef.current) {
        channel.send({
          type: 'broadcast',
          event: 'game_message',
          payload: { type: 'left', player: localPlayer } satisfies GameMessage,
        });
      }
      channel.unsubscribe();
      channelRef.current = null;
    };
  }, [gameId, localPlayer, enabled, handleIncoming, recoverFromDB]);

  const broadcastAction = useCallback((action: PlayerAction) => {
    const seq = sendSeq.current++;
    const move = serializeAction(action, localPlayer, seq, gameStartTime.current);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'game_message',
      payload: { type: 'action', move, player: localPlayer, seq } satisfies GameMessage,
    });
    onRecordMove(move);
    // Push "your turn" to the opponent (their app may be backgrounded). Fire-and-forget.
    apiFetch('/api/games/notify-turn', {
      method: 'POST',
      body: JSON.stringify({ gameId }),
    }).catch(() => {});
  }, [localPlayer, onRecordMove, gameId]);

  const broadcastPlacement = useCallback((pos: Pos) => {
    const seq = sendSeq.current++;
    channelRef.current?.send({
      type: 'broadcast',
      event: 'game_message',
      payload: { type: 'placement', pos: [pos.x, pos.y], player: localPlayer, turn: seq, seq } satisfies GameMessage,
    });
    const move = serializePlacement(pos, localPlayer, seq, gameStartTime.current);
    onRecordMove(move);
  }, [localPlayer, onRecordMove]);

  const broadcastResign = useCallback(() => {
    const seq = sendSeq.current++;
    channelRef.current?.send({
      type: 'broadcast',
      event: 'game_message',
      payload: { type: 'resign', player: localPlayer, seq } satisfies GameMessage,
    });
    // Persist resign to DB so the opponent can recover it via recoverFromDB
    // even if they were disconnected when the channel broadcast was sent.
    onRecordMove(serializeResign(localPlayer, seq, gameStartTime.current));
  }, [localPlayer, onRecordMove]);

  const broadcastRematchRequest = useCallback(() => {
    channelRef.current?.send({
      type: 'broadcast',
      event: 'game_message',
      payload: { type: 'rematch_request', player: localPlayer } satisfies GameMessage,
    });
  }, [localPlayer]);

  // Returns a Promise so callers that navigate immediately after broadcasting
  // can await delivery before the channel closes on page unload.
  const broadcastRematchAccept = useCallback((newGameId: string): Promise<void> => {
    if (!channelRef.current) return Promise.resolve();
    return channelRef.current.send({
      type: 'broadcast',
      event: 'game_message',
      payload: { type: 'rematch_accept', player: localPlayer, gameId: newGameId } satisfies GameMessage,
    }).then(() => {}).catch(() => {});
  }, [localPlayer]);

  const broadcastRematchDecline = useCallback(() => {
    channelRef.current?.send({
      type: 'broadcast',
      event: 'game_message',
      payload: { type: 'rematch_decline', player: localPlayer } satisfies GameMessage,
    });
  }, [localPlayer]);

  const broadcastLeft = useCallback(() => {
    channelRef.current?.send({
      type: 'broadcast',
      event: 'game_message',
      payload: { type: 'left', player: localPlayer } satisfies GameMessage,
    });
  }, [localPlayer]);

  return {
    connectionStatus,
    playersOnline,
    broadcastAction,
    broadcastPlacement,
    broadcastResign,
    broadcastRematchRequest,
    broadcastRematchAccept,
    broadcastRematchDecline,
    broadcastLeft,
  };
}
