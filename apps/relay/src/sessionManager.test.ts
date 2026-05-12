import WebSocket from 'ws';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { broadcast } from './broadcast.js';
import { SessionManager } from './sessionManager.js';
import type { ProviderConfig, StatusEvent } from './types.js';
import type { LiveTranslationProvider } from './providers/LiveTranslationProvider.js';

describe('SessionManager', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('sends an error and closes a second speaker connection immediately', () => {
    const manager = new SessionManager();
    const firstSpeaker = createMockWebSocket();
    const secondSpeaker = createMockWebSocket();

    manager.addSpeaker(firstSpeaker, () => createMockProvider());
    manager.addSpeaker(secondSpeaker, () => createMockProvider());

    expect(secondSpeaker.send).toHaveBeenCalledTimes(1);
    expect(JSON.parse(secondSpeaker.sentMessages[0] ?? '{}')).toEqual({
      type: 'error',
      message: 'speaker already connected',
    });
    expect(secondSpeaker.close).toHaveBeenCalledTimes(1);
    expect(manager.speakerSocket).toBe(firstSpeaker);
  });

  it('sends current active status to a subscriber that joins during an active session', async () => {
    const manager = new SessionManager();
    const subscriber = createMockWebSocket();
    const provider = createMockProvider();

    manager.addSpeaker(createMockWebSocket(), () => provider);
    await manager.startSession({ systemPrompt: 'translate Thai to English' });

    manager.addSubscriber(subscriber);

    expect(subscriber.send).toHaveBeenCalledTimes(1);
    const status = JSON.parse(subscriber.sentMessages[0] ?? '{}') as StatusEvent;
    expect(status).toMatchObject({
      type: 'status',
      stage: 'relay',
      state: 'connected',
      message: 'session state: active',
    });
  });

  it('stops the active provider and notifies subscribers when the speaker disconnects', async () => {
    const manager = new SessionManager();
    const subscriber = createMockWebSocket();
    const provider = createMockProvider();

    manager.addSubscriber(subscriber);
    manager.addSpeaker(createMockWebSocket(), () => provider);
    await manager.startSession({ systemPrompt: 'translate Thai to English' });

    await manager.removeSpeaker();

    expect(provider.stop).toHaveBeenCalledTimes(1);
    expect(manager.speakerSocket).toBeNull();
    expect(manager.provider).toBeNull();
    expect(manager.sessionState).toBe('idle');
    expect(lastJsonMessage(subscriber)).toMatchObject({
      type: 'status',
      stage: 'relay',
      state: 'disconnected',
    });
  });

  it('forwards audio only while the provider session is active', async () => {
    const manager = new SessionManager();
    const provider = createMockProvider();
    const pcm = new Int16Array([1, -2, 3]);

    manager.addSpeaker(createMockWebSocket(), () => provider);
    manager.sendAudioToProvider(pcm);

    expect(provider.sendAudio).not.toHaveBeenCalled();

    await manager.startSession({ systemPrompt: 'translate Thai to English' });
    manager.sendAudioToProvider(pcm);

    expect(provider.sendAudio).toHaveBeenCalledTimes(1);
    expect(provider.sendAudio).toHaveBeenCalledWith(pcm);
  });
});

describe('broadcast', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  it('sends JSON to open sockets and removes closed sockets without throwing', () => {
    const openSocket = createMockWebSocket(WebSocket.OPEN);
    const closedSocket = createMockWebSocket(WebSocket.CLOSED);
    const sockets = new Set<WebSocket>([openSocket, closedSocket]);
    const event: StatusEvent = {
      type: 'status',
      stage: 'broadcast',
      state: 'connected',
      timestamp: 123,
    };

    expect(() => broadcast(sockets, event)).not.toThrow();

    expect(openSocket.send).toHaveBeenCalledWith(JSON.stringify(event));
    expect(sockets.has(openSocket)).toBe(true);
    expect(sockets.has(closedSocket)).toBe(false);
  });

  it('removes an open socket if send throws', () => {
    const throwingSocket = createMockWebSocket(WebSocket.OPEN);
    throwingSocket.send.mockImplementation(() => {
      throw new Error('socket write failed');
    });
    const sockets = new Set<WebSocket>([throwingSocket]);

    expect(() =>
      broadcast(sockets, { type: 'status', stage: 'broadcast', state: 'connected', timestamp: 123 }),
    ).not.toThrow();

    expect(sockets.has(throwingSocket)).toBe(false);
  });
});

function createMockProvider(): LiveTranslationProvider {
  return {
    state: 'disconnected',
    start: vi.fn(async (_config: ProviderConfig) => undefined),
    sendAudio: vi.fn(),
    stop: vi.fn(async () => undefined),
  };
}

type MockWebSocket = WebSocket & {
  sentMessages: string[];
  send: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
};

function createMockWebSocket(readyState: number = WebSocket.OPEN): MockWebSocket {
  const sentMessages: string[] = [];
  return {
    readyState,
    sentMessages,
    send: vi.fn((payload: string) => {
      sentMessages.push(payload);
    }),
    close: vi.fn(),
  } as unknown as MockWebSocket;
}

function lastJsonMessage(socket: MockWebSocket): unknown {
  const lastMessage = socket.sentMessages.at(-1);
  return lastMessage ? JSON.parse(lastMessage) : undefined;
}
