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
  state: GameState;
  onRemoteAction: (action: PlayerAction) => void;
  onRemotePlace: (pos: Pos) => void;
  onResign: (player: PlayerColor) => void;
  onRecordMove: (move: import('@/lib/supabase/types').SerializedMove) => void;
}

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';

export function useMultiplayerSync({
  gameId,
  localPlayer,
  state,
  onRemoteAction,
  onRemotePlace,
  onResign,
  onRecordMove,
}: MultiplayerSyncProps) {
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');
  const [opponentOnline, setOpponentOnline] = useState(false);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const gameStartTime = useRef(Date.now());
  const turnCounter = useRef(0);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase.channel(gameChannelName(gameId), {
      config: { presence: { key: localPlayer } },
    });

    channel
      .on('broadcast', { event: 'game_message' }, ({ payload }: { payload: GameMessage }) => {
        switch (payload.type) {
          case 'action':
            if (payload.player !== localPlayer) {
              onRemoteAction(deserializeAction(payload.move));
            }
            break;
          case 'placement':
            if (payload.player !== localPlayer) {
              onRemotePlace({ x: payload.pos[0], y: payload.pos[1] });
            }
            break;
          case 'resign':
            if (payload.player !== localPlayer) {
              onResign(payload.player);
            }
            break;
        }
      })
      .on('presence', { event: 'sync' }, () => {
        const presenceState = channel.presenceState();
        const players = Object.keys(presenceState);
        setOpponentOnline(players.length > 1);
      })
      .subscribe(async (status: string) => {
        if (status === 'SUBSCRIBED') {
          setConnectionStatus('connected');
          await channel.track({ player: localPlayer, online_at: new Date().toISOString() });
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
          setConnectionStatus('disconnected');
        }
      });

    channelRef.current = channel;

    return () => {
      channel.unsubscribe();
      channelRef.current = null;
    };
  }, [gameId, localPlayer]); // eslint-disable-line react-hooks/exhaustive-deps

  const broadcastAction = useCallback((action: PlayerAction) => {
    const move = serializeAction(action, localPlayer, turnCounter.current++, gameStartTime.current);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'game_message',
      payload: { type: 'action', move, player: localPlayer } satisfies GameMessage,
    });
    onRecordMove(move);
  }, [localPlayer, onRecordMove]);

  const broadcastPlacement = useCallback((pos: Pos) => {
    const turn = turnCounter.current++;
    channelRef.current?.send({
      type: 'broadcast',
      event: 'game_message',
      payload: { type: 'placement', pos: [pos.x, pos.y], player: localPlayer, turn } satisfies GameMessage,
    });
    const move = serializePlacement(pos, localPlayer, turn, gameStartTime.current);
    onRecordMove(move);
  }, [localPlayer, onRecordMove]);

  const broadcastResign = useCallback(() => {
    channelRef.current?.send({
      type: 'broadcast',
      event: 'game_message',
      payload: { type: 'resign', player: localPlayer } satisfies GameMessage,
    });
  }, [localPlayer]);

  return {
    connectionStatus,
    opponentOnline,
    broadcastAction,
    broadcastPlacement,
    broadcastResign,
  };
}
