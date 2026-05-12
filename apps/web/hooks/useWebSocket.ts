'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PCMChunk } from '@/types/audio';
import {
  createSpeakerWebSocket,
  type SpeakerWebSocketClient,
  type WebSocketState
} from '@/lib/relay/websocketClient';

export interface UseSpeakerWebSocketResult {
  wsState: WebSocketState;
  sendChunk(chunk: PCMChunk): void;
  sendCommand(type: string, payload?: Record<string, unknown>): void;
}

function isWebSocketState(value: unknown): value is WebSocketState {
  return (
    value === 'disconnected' ||
    value === 'connecting' ||
    value === 'connected' ||
    value === 'reconnecting' ||
    value === 'error'
  );
}

export function useSpeakerWebSocket(relayUrl: string): UseSpeakerWebSocketResult {
  const [wsState, setWsState] = useState<WebSocketState>('disconnected');
  const clientRef = useRef<SpeakerWebSocketClient | null>(null);

  useEffect(() => {
    if (!relayUrl) {
      setWsState('disconnected');
      return;
    }

    const client = createSpeakerWebSocket(relayUrl, (message) => {
      if ('state' in message && isWebSocketState(message.state)) {
        setWsState(message.state);
      }

      console.info('[speaker-websocket] status_message', message);
    });

    clientRef.current = client;
    setWsState(client.state);

    return () => {
      client.disconnect();
      if (clientRef.current === client) {
        clientRef.current = null;
      }
      setWsState('disconnected');
    };
  }, [relayUrl]);

  const sendChunk = useCallback((chunk: PCMChunk) => {
    clientRef.current?.sendChunk(chunk);
  }, []);

  const sendCommand = useCallback((type: string, payload: Record<string, unknown> = {}) => {
    if (clientRef.current?.state !== 'connected') {
      console.warn('[speaker-websocket] command_dropped_not_connected', { state: clientRef.current?.state ?? 'disconnected', type });
      return;
    }

    clientRef.current.sendText(JSON.stringify({ type, ...payload }));
  }, []);

  return { wsState, sendChunk, sendCommand };
}
