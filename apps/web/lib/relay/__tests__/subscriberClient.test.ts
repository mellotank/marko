import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSubscriberWebSocket } from '../subscriberClient';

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

  receive(data: string | ArrayBuffer): void {
    this.dispatch('message', new MessageEvent('message', { data }));
  }

  private dispatch(type: MockWebSocketEvent, event: Event | MessageEvent): void {
    this.handlers.get(type)?.forEach((handler) => handler(event));
  }
}

describe('createSubscriberWebSocket', () => {
  beforeEach(() => {
    MockWebSocket.instances = [];
    vi.stubGlobal('WebSocket', MockWebSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('connects to the provided relay URL without adding a path suffix and emits state changes', () => {
    const onStateChange = vi.fn();
    const client = createSubscriberWebSocket('ws://relay.test', {
      onCaption: vi.fn(),
      onStatus: vi.fn(),
      onStateChange
    });

    expect(MockWebSocket.instances[0].url).toBe('ws://relay.test');
    expect(MockWebSocket.instances[0].binaryType).toBe('arraybuffer');
    expect(client.state).toBe('connecting');
    expect(onStateChange).toHaveBeenCalledWith('connecting');

    MockWebSocket.instances[0].open();

    expect(client.state).toBe('connected');
    expect(onStateChange).toHaveBeenLastCalledWith('connected');
  });

  it('routes caption and status JSON messages to typed callbacks', () => {
    const onCaption = vi.fn();
    const onStatus = vi.fn();
    createSubscriberWebSocket('ws://relay.test', {
      onCaption,
      onStatus,
      onStateChange: vi.fn()
    });
    const ws = MockWebSocket.instances[0];

    const caption = {
      type: 'caption',
      id: 'caption-1',
      text: 'Grace and peace',
      timestamp: 123,
      isFinal: true
    };
    const status = {
      type: 'status',
      stage: 'provider',
      state: 'connected',
      message: 'Gemini session active',
      timestamp: 124
    };

    ws.receive(JSON.stringify(caption));
    ws.receive(JSON.stringify(status));

    expect(onCaption).toHaveBeenCalledWith(caption);
    expect(onStatus).toHaveBeenCalledWith(status);
  });

  it('ignores malformed and unknown JSON messages without crashing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const onCaption = vi.fn();
    const onStatus = vi.fn();
    createSubscriberWebSocket('ws://relay.test', {
      onCaption,
      onStatus,
      onStateChange: vi.fn()
    });
    const ws = MockWebSocket.instances[0];

    expect(() => ws.receive('{malformed')).not.toThrow();
    expect(() => ws.receive('{"type":"caption","id":"missing-fields"}')).not.toThrow();

    expect(onCaption).not.toHaveBeenCalled();
    expect(onStatus).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('[subscriber-websocket] malformed_json_ignored');
    expect(warn).toHaveBeenCalledWith('[subscriber-websocket] unknown_message_ignored');
  });

  it('does not reconnect automatically after close or error', () => {
    const onStateChange = vi.fn();
    const client = createSubscriberWebSocket('ws://relay.test', {
      onCaption: vi.fn(),
      onStatus: vi.fn(),
      onStateChange
    });
    const ws = MockWebSocket.instances[0];

    ws.open();
    ws.fail();

    expect(client.state).toBe('error');
    expect(MockWebSocket.instances).toHaveLength(1);

    ws.close();

    expect(client.state).toBe('disconnected');
    expect(MockWebSocket.instances).toHaveLength(1);
    expect(onStateChange).toHaveBeenLastCalledWith('disconnected');
  });
});
