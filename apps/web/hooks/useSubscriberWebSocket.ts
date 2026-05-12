'use client';

import { useEffect, useState } from 'react';
import {
  createSubscriberWebSocket,
  type SubscriberWebSocketClient
} from '@/lib/relay/subscriberClient';
import type { WebSocketState } from '@/lib/relay/websocketClient';
import type { CaptionEvent, StatusEvent } from '@/types/relay';

export interface UseSubscriberWebSocketResult {
  wsState: WebSocketState;
  latestCaption: CaptionEvent | null;
  latestStatus: StatusEvent | null;
}

export function useSubscriberWebSocket(relayUrl: string): UseSubscriberWebSocketResult {
  const [wsState, setWsState] = useState<WebSocketState>('disconnected');
  const [latestCaption, setLatestCaption] = useState<CaptionEvent | null>(null);
  const [latestStatus, setLatestStatus] = useState<StatusEvent | null>(null);

  useEffect(() => {
    if (!relayUrl) {
      setWsState('disconnected');
      setLatestCaption(null);
      setLatestStatus(null);
      return;
    }

    const client: SubscriberWebSocketClient = createSubscriberWebSocket(relayUrl, {
      onCaption: setLatestCaption,
      onStatus: setLatestStatus,
      onStateChange: setWsState
    });

    setWsState(client.state);

    return () => {
      client.disconnect();
      setWsState('disconnected');
    };
  }, [relayUrl]);

  return { wsState, latestCaption, latestStatus };
}
