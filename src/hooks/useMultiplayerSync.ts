'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { gameChannelName, type GameMessage } from '@/lib/multiplayer/channel';
import { deserializeAction, serializeAction, serializePlacement } from '@/lib/multiplayer/serialization';
import type { GameState, PlayerAction, PlayerColor, Pos } from '@/lib/types';
import type { RealtimeChannel } from '@supabase/supabase-js';

interface MultiplayerSyncProps {
  gameId: string;
  localPlayer: PlayerColor;
  enabled: boolean;
  state: GameState;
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
  const gameStartTime = useRef(Date.now());

  // Sequence tracking: per-sender receive counters (each player independently counts from 0)
  const sendSeq = useRef(0);
  const lastReceivedSeqMap = useRef<Map<PlayerColor, number>>(new Map());

  // Per-sender buffer for out-of-order messages
  const messageBufferMap = useRef<Map<PlayerColor, Map<number, GameMessage>>>(new Map());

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

  // Recover missed moves from DB on reconnect
  const recoverFromDB = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from('games')
      .select('moves')
      .eq('id', gameId)
      .single();

    if (!data?.moves) return;

    const moves = data.moves as import('@/lib/supabase/types').SerializedMove[];
    // Replay any moves we haven't seen yet (per-sender deduplication)
    for (const move of moves) {
      if (move.player === localPlayer) continue; // skip our own moves
      const sender = move.player as PlayerColor;
      const senderLastSeq = lastReceivedSeqMap.current.get(sender) ?? -1;
      if (move.turn <= senderLastSeq) continue;

      lastReceivedSeqMap.current.set(sender, move.turn);

      // Placement moves are stored with from===to and side==='none'.
      // They must be replayed as placements, not actions.
      const isPlacement =
        move.from[0] === move.to[0] &&
        move.from[1] === move.to[1] &&
        move.wall.side === 'none';

      if (isPlacement) {
        onRemotePlaceRef.current({ x: move.from[0], y: move.from[1] });
      } else {
        onRemoteActionRef.current(deserializeAction(move));
      }
    }

    // Flush any messages that arrived out-of-order during the async DB fetch
    const sendersProcessed = new Set(moves.map(m => m.player as PlayerColor));
    for (const sender of sendersProcessed) {
      if (sender !== localPlayer) flushBufferForSender(sender);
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
        // Remove self from the set for "others online" tracking
        onlineNow.delete(localPlayer);
        setPlayersOnline(prev => {
          // Check if any previously-online player has gone offline
          for (const p of prev) {
            if (!onlineNow.has(p) && !notifiedLeftRef.current.has(p)) {
              notifiedLeftRef.current.add(p);
              onPlayerLeftRef.current?.(p);
            }
          }
          return onlineNow;
        });
      })
      .subscribe(async (status: string) => {
        if (status === 'SUBSCRIBED') {
          setConnectionStatus('connected');
          notifiedLeftRef.current = new Set();
          await channel.track({ player: localPlayer, online_at: new Date().toISOString() });
          // On reconnect, recover any moves we may have missed
          await recoverFromDB();
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
          setConnectionStatus('disconnected');
        }
      });

    channelRef.current = channel;

    return () => {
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
  }, [localPlayer, onRecordMove]);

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
  }, [localPlayer]);

  const broadcastRematchRequest = useCallback(() => {
    channelRef.current?.send({
      type: 'broadcast',
      event: 'game_message',
      payload: { type: 'rematch_request', player: localPlayer } satisfies GameMessage,
    });
  }, [localPlayer]);

  const broadcastRematchAccept = useCallback((newGameId: string) => {
    channelRef.current?.send({
      type: 'broadcast',
      event: 'game_message',
      payload: { type: 'rematch_accept', player: localPlayer, gameId: newGameId } satisfies GameMessage,
    });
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
