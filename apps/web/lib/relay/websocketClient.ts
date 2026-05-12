import type { PCMChunk } from '@/types/audio';

export type WebSocketState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export interface SpeakerWebSocketClient {
  sendChunk(chunk: PCMChunk): void;
  sendText(json: string): void;
  disconnect(): void;
  readonly state: WebSocketState;
}

const AUDIO_CHUNK_TYPE = 0x01;
const PCM_SAMPLE_COUNT = 960;
const PCM_BYTES_PER_SAMPLE = 2;
const FRAME_HEADER_BYTES = 5;
const AUDIO_FRAME_BYTES = FRAME_HEADER_BYTES + PCM_SAMPLE_COUNT * PCM_BYTES_PER_SAMPLE;
const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 16000, 30000] as const;

function getReconnectDelay(attempt: number): number {
  return RECONNECT_DELAYS_MS[Math.min(attempt, RECONNECT_DELAYS_MS.length - 1)];
}

function normaliseMessageData(data: unknown): string | null {
  if (typeof data === 'string') {
    return data;
  }

  if (data instanceof ArrayBuffer) {
    return new TextDecoder().decode(data);
  }

  return null;
}

export function createSpeakerWebSocket(
  url: string,
  onStatusMessage: (msg: object) => void
): SpeakerWebSocketClient {
  let state: WebSocketState = 'disconnected';
  let ws: WebSocket | null = null;
  let reconnectAttempt = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let manuallyDisconnected = false;

  const emitState = (nextState: WebSocketState, detail?: object): void => {
    state = nextState;
    const message = { type: 'websocket_state', state: nextState, ...detail };
    console.info('[speaker-websocket] state_change', message);
    onStatusMessage(message);
  };

  const clearReconnectTimer = (): void => {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const scheduleReconnect = (reason: 'close' | 'error'): void => {
    if (manuallyDisconnected || reconnectTimer) {
      return;
    }

    const delayMs = getReconnectDelay(reconnectAttempt);
    reconnectAttempt += 1;
    emitState('reconnecting', { reason, delayMs });

    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect('reconnecting');
    }, delayMs);
  };

  const handleIncomingMessage = (event: MessageEvent): void => {
    const json = normaliseMessageData(event.data);
    if (!json) {
      return;
    }

    try {
      const parsed = JSON.parse(json);
      if (parsed && typeof parsed === 'object') {
        onStatusMessage(parsed);
      }
    } catch {
      console.warn('[speaker-websocket] malformed_json_ignored');
    }
  };

  const connect = (connectingState: Extract<WebSocketState, 'connecting' | 'reconnecting'>): void => {
    if (manuallyDisconnected) {
      return;
    }

    emitState(connectingState);
    ws = new WebSocket(url);
    ws.binaryType = 'arraybuffer';

    ws.addEventListener('open', () => {
      reconnectAttempt = 0;
      emitState('connected');
    });

    ws.addEventListener('message', handleIncomingMessage);

    ws.addEventListener('close', () => {
      if (manuallyDisconnected) {
        emitState('disconnected');
        return;
      }
      scheduleReconnect('close');
    });

    ws.addEventListener('error', () => {
      if (manuallyDisconnected) {
        return;
      }
      emitState('error');
      scheduleReconnect('error');
    });
  };

  connect('connecting');

  return {
    get state() {
      return state;
    },

    sendChunk(chunk: PCMChunk): void {
      if (state !== 'connected' || !ws || ws.readyState !== WebSocket.OPEN) {
        console.warn('[speaker-websocket] chunk_dropped_not_connected', { state });
        return;
      }

      const frame = new ArrayBuffer(AUDIO_FRAME_BYTES);
      const view = new DataView(frame);
      const bytes = new Uint8Array(frame);
      view.setUint8(0, AUDIO_CHUNK_TYPE);
      view.setUint32(1, chunk.timestamp >>> 0, false);

      const pcmBytes = new Uint8Array(chunk.data.buffer, chunk.data.byteOffset, chunk.data.byteLength);
      bytes.set(pcmBytes.subarray(0, PCM_SAMPLE_COUNT * PCM_BYTES_PER_SAMPLE), FRAME_HEADER_BYTES);

      ws.send(frame);
    },

    sendText(json: string): void {
      if (state !== 'connected' || !ws || ws.readyState !== WebSocket.OPEN) {
        console.warn('[speaker-websocket] text_dropped_not_connected', { state });
        return;
      }

      ws.send(json);
    },

    disconnect(): void {
      manuallyDisconnected = true;
      clearReconnectTimer();

      if (ws && ws.readyState !== WebSocket.CLOSED) {
        ws.close();
      }

      ws = null;
      emitState('disconnected');
    }
  };
}
