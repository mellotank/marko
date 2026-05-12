import type { CaptionEvent, StatusEvent } from '@/types/relay';
import type { WebSocketState } from '@/lib/relay/websocketClient';

export interface SubscriberWebSocketCallbacks {
  onCaption(event: CaptionEvent): void;
  onStatus(event: StatusEvent): void;
  onStateChange(state: WebSocketState): void;
}

export interface SubscriberWebSocketClient {
  disconnect(): void;
  readonly state: WebSocketState;
}

const STATUS_STAGES = new Set<StatusEvent['stage']>(['mic', 'relay', 'provider', 'broadcast']);
const STATUS_STATES = new Set<StatusEvent['state']>(['connected', 'disconnected', 'error', 'degraded']);

function normaliseMessageData(data: unknown): string | null {
  if (typeof data === 'string') {
    return data;
  }

  if (data instanceof ArrayBuffer) {
    return new TextDecoder().decode(data);
  }

  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isCaptionEvent(value: unknown): value is CaptionEvent {
  return (
    isRecord(value) &&
    value.type === 'caption' &&
    typeof value.id === 'string' &&
    typeof value.text === 'string' &&
    typeof value.timestamp === 'number' &&
    typeof value.isFinal === 'boolean'
  );
}

function isStatusEvent(value: unknown): value is StatusEvent {
  return (
    isRecord(value) &&
    value.type === 'status' &&
    typeof value.stage === 'string' &&
    STATUS_STAGES.has(value.stage as StatusEvent['stage']) &&
    typeof value.state === 'string' &&
    STATUS_STATES.has(value.state as StatusEvent['state']) &&
    (value.message === undefined || typeof value.message === 'string') &&
    typeof value.timestamp === 'number'
  );
}

export function createSubscriberWebSocket(
  url: string,
  callbacks: SubscriberWebSocketCallbacks
): SubscriberWebSocketClient {
  let state: WebSocketState = 'disconnected';
  let ws: WebSocket | null = null;
  let manuallyDisconnected = false;

  const emitState = (nextState: WebSocketState): void => {
    state = nextState;
    console.info('[subscriber-websocket] state_change', { state: nextState });
    callbacks.onStateChange(nextState);
  };

  const handleIncomingMessage = (event: MessageEvent): void => {
    const json = normaliseMessageData(event.data);
    if (!json) {
      console.warn('[subscriber-websocket] non_json_message_ignored');
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      console.warn('[subscriber-websocket] malformed_json_ignored');
      return;
    }

    if (isCaptionEvent(parsed)) {
      callbacks.onCaption(parsed);
      return;
    }

    if (isStatusEvent(parsed)) {
      callbacks.onStatus(parsed);
      return;
    }

    console.warn('[subscriber-websocket] unknown_message_ignored');
  };

  emitState('connecting');
  ws = new WebSocket(url);
  ws.binaryType = 'arraybuffer';

  ws.addEventListener('open', () => {
    emitState('connected');
  });

  ws.addEventListener('message', handleIncomingMessage);

  ws.addEventListener('close', () => {
    emitState('disconnected');
  });

  ws.addEventListener('error', () => {
    if (manuallyDisconnected) {
      return;
    }

    emitState('error');
  });

  return {
    get state() {
      return state;
    },

    disconnect(): void {
      manuallyDisconnected = true;

      if (ws && ws.readyState !== WebSocket.CLOSED) {
        ws.close();
      } else {
        emitState('disconnected');
      }

      ws = null;
    }
  };
}
