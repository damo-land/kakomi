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
  onRematchAccept?: (newGameId: string) => void;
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

  // Sequence tracking: separate counters for send and receive
  const sendSeq = useRef(0);
  const lastReceivedSeq = useRef(-1);

  // Buffer for out-of-order messages
  const messageBuffer = useRef<Map<number, GameMessage>>(new Map());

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

  // Flush any buffered messages that are now in-order
  const flushBuffer = useCallback(() => {
    const buffer = messageBuffer.current;
    while (buffer.has(lastReceivedSeq.current + 1)) {
      const nextSeq = lastReceivedSeq.current + 1;
      const msg = buffer.get(nextSeq)!;
      buffer.delete(nextSeq);
      lastReceivedSeq.current = nextSeq;
      processMessage(msg);
    }
  }, [processMessage]);

  // Handle an incoming message with sequence validation
  const handleIncoming = useCallback((msg: GameMessage) => {
    if (msg.type === 'ping') return;

    // Non-sequenced messages (no seq number)
    if (msg.type === 'rematch_request') {
      if (msg.player !== localPlayer) onRematchRequestRef.current?.();
      return;
    }
    if (msg.type === 'rematch_accept') {
      if (msg.player !== localPlayer) onRematchAcceptRef.current?.(msg.gameId);
      return;
    }
    if (msg.type === 'rematch_decline') {
      if (msg.player !== localPlayer) onRematchDeclineRef.current?.();
      return;
    }
    if (msg.type === 'left') {
      if (msg.player !== localPlayer) onPlayerLeftRef.current?.(msg.player as PlayerColor);
      return;
    }

    const seq = 'seq' in msg ? msg.seq : -1;
    if (seq < 0) return;

    // Already processed — deduplicate (e.g. reconnect replay)
    if (seq <= lastReceivedSeq.current) return;

    // Next expected — process immediately
    if (seq === lastReceivedSeq.current + 1) {
      lastReceivedSeq.current = seq;
      processMessage(msg);
      flushBuffer();
    } else {
      // Out-of-order — buffer for later
      messageBuffer.current.set(seq, msg);
    }
  }, [processMessage, flushBuffer]);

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
    // Replay any moves we haven't seen yet
    for (const move of moves) {
      if (move.turn <= lastReceivedSeq.current) continue;
      if (move.player === localPlayer) continue; // skip our own moves

      lastReceivedSeq.current = move.turn;
      onRemoteActionRef.current(deserializeAction(move));
    }
  }, [gameId, localPlayer]);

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
            if (!onlineNow.has(p)) {
              onPlayerLeftRef.current?.(p);
            }
          }
          return onlineNow;
        });
      })
      .subscribe(async (status: string) => {
        if (status === 'SUBSCRIBED') {
          setConnectionStatus('connected');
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
