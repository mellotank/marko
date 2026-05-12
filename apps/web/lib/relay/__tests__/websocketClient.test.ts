import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSpeakerWebSocket } from '../websocketClient';
import type { PCMChunk } from '@/types/audio';

type MockWebSocketEvent = 'open' | 'close' | 'error' | 'message';
type MockWebSocketHandler = (event: Event | MessageEvent) => void;

class MockWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static instances: MockWebSocket[] = [];

  readonly url: string;
  binaryType: BinaryType = 'blob';
  readyState = MockWebSocket.CONNECTING;
  sent: ArrayBuffer[] = [];
  sentText: string[] = [];
  private handlers = new Map<MockWebSocketEvent, Set<MockWebSocketHandler>>();

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  addEventListener(type: MockWebSocketEvent, handler: MockWebSocketHandler): void {
    const handlers = this.handlers.get(type) ?? new Set<MockWebSocketHandler>();
    handlers.add(handler);
    this.handlers.set(type, handlers);
  }

  send(data: string | ArrayBufferLike | Blob | ArrayBufferView): void {
    if (typeof data === 'string') {
      this.sentText.push(data);
      return;
    }

    if (data instanceof ArrayBuffer) {
      this.sent.push(data);
      return;
    }

    throw new Error('MockWebSocket expected a string command or ArrayBuffer frame.');
  }

  close(): void {
    this.readyState = MockWebSocket.CLOSED;
    this.dispatch('close', new Event('close'));
  }

  open(): void {
    this.readyState = MockWebSocket.OPEN;
    this.dispatch('open', new Event('open'));
  }

  fail(): void {
    this.dispatch('error', new Event('error'));
  }

  receive(data: string): void {
    this.dispatch('message', new MessageEvent('message', { data }));
  }

  private dispatch(type: MockWebSocketEvent, event: Event | MessageEvent): void {
    this.handlers.get(type)?.forEach((handler) => handler(event));
  }
}

function pcmChunk(timestamp: number, data = new Int16Array(960)): PCMChunk {
  return {
    sampleRate: 16000,
    channelCount: 1,
    sampleCount: 960,
    timestamp,
    data
  };
}

describe('createSpeakerWebSocket', () => {
  beforeEach(() => {
    MockWebSocket.instances = [];
    vi.stubGlobal('WebSocket', MockWebSocket);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sends a 1925-byte binary audio frame with marker, big-endian timestamp, and zero PCM payload', () => {
    const client = createSpeakerWebSocket('ws://relay.test/speaker', vi.fn());
    const ws = MockWebSocket.instances[0];
    ws.open();

    client.sendChunk(pcmChunk(1000));

    expect(ws.binaryType).toBe('arraybuffer');
    expect(ws.sent).toHaveLength(1);
    expect(ws.sent[0].byteLength).toBe(1925);

    const view = new DataView(ws.sent[0]);
    const bytes = new Uint8Array(ws.sent[0]);
    expect(view.getUint8(0)).toBe(0x01);
    expect(view.getUint32(1, false)).toBe(1000);
    expect(bytes.slice(5).every((byte) => byte === 0)).toBe(true);
  });

  it('encodes non-zero PCM samples as little-endian bytes after a big-endian timestamp', () => {
    const data = new Int16Array(960);
    data[0] = 100;
    const client = createSpeakerWebSocket('ws://relay.test/speaker', vi.fn());
    const ws = MockWebSocket.instances[0];
    ws.open();

    client.sendChunk(pcmChunk(0xdeadbeef, data));

    const view = new DataView(ws.sent[0]);
    expect(view.getUint8(0)).toBe(0x01);
    expect(view.getUint32(1, false)).toBe(0xdeadbeef);
    expect(view.getInt16(5, true)).toBe(100);
  });

  it('schedules an exponential-backoff reconnect when the socket closes', () => {
    vi.useFakeTimers();
    const onStatusMessage = vi.fn();
    const client = createSpeakerWebSocket('ws://relay.test/speaker', onStatusMessage);
    const ws = MockWebSocket.instances[0];
    ws.open();

    ws.close();

    expect(client.state).toBe('reconnecting');
    expect(onStatusMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'websocket_state', state: 'reconnecting', reason: 'close', delayMs: 1000 })
    );
    expect(MockWebSocket.instances).toHaveLength(1);

    vi.advanceTimersByTime(999);
    expect(MockWebSocket.instances).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(MockWebSocket.instances).toHaveLength(2);
    expect(MockWebSocket.instances[1].url).toBe('ws://relay.test/speaker');
    expect(client.state).toBe('reconnecting');
  });

  it('does not throw or send when asked to send while disconnected', () => {
    const client = createSpeakerWebSocket('ws://relay.test/speaker', vi.fn());
    const ws = MockWebSocket.instances[0];

    client.disconnect();

    expect(() => client.sendChunk(pcmChunk(1))).not.toThrow();
    expect(ws.sent).toHaveLength(0);
  });

  it('sends text command frames only while connected', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const client = createSpeakerWebSocket('ws://relay.test/speaker', vi.fn());
    const ws = MockWebSocket.instances[0];

    client.sendText('{"type":"start_session"}');
    expect(ws.sentText).toHaveLength(0);
    expect(warn).toHaveBeenCalledWith('[speaker-websocket] text_dropped_not_connected', { state: 'connecting' });

    ws.open();
    client.sendText('{"type":"start_session","glossary":"term | translation"}');

    expect(ws.sentText).toEqual(['{"type":"start_session","glossary":"term | translation"}']);
  });

  it('parses relay JSON status messages and ignores malformed JSON without crashing', () => {
    const onStatusMessage = vi.fn();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    createSpeakerWebSocket('ws://relay.test/speaker', onStatusMessage);
    const ws = MockWebSocket.instances[0];

    ws.receive('{"type":"ack","sequence":1}');
    expect(onStatusMessage).toHaveBeenCalledWith({ type: 'ack', sequence: 1 });

    expect(() => ws.receive('{malformed')).not.toThrow();
    expect(warn).toHaveBeenCalledWith('[speaker-websocket] malformed_json_ignored');
  });
});
