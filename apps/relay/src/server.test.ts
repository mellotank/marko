import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import WebSocket, { WebSocketServer, type RawData } from 'ws';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import { createRelayHandlers, handleRelayHttpRequest } from './server.js';
import { SessionManager } from './sessionManager.js';
import type { CaptionEvent, ProviderConfig } from './types.js';
import type { LiveTranslationProvider } from './providers/LiveTranslationProvider.js';


describe('handleRelayHttpRequest', () => {
  it('serves a helpful response for browser health checks on the relay port', async () => {
    const server = createServer(handleRelayHttpRequest);
    await listenOnEphemeralPort(server);

    try {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        throw new Error('Expected HTTP server to listen on an address object');
      }

      const response = await fetch(`http://127.0.0.1:${(address as AddressInfo).port}/`);
      const body = await response.text();

      expect(response.status).toBe(200);
      expect(body).toContain('Marko Bravo relay is running.');
      expect(body).toContain('speaker: /speaker');
    } finally {
      await closeHttpServer(server);
    }
  });
});

describe('createRelayHandlers', () => {
  let wss: WebSocketServer;
  let manager: SessionManager;
  let provider: MockProvider;
  let providerFactory: Mock<() => MockProvider>;
  let port: number;
  let clients: TrackedWebSocket[];
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    clients = [];
    manager = new SessionManager();
    provider = createMockProvider();
    providerFactory = vi.fn(() => provider);
    wss = new WebSocketServer({ port: 0 });
    createRelayHandlers(wss, manager, providerFactory);
    await waitForServerListening(wss);

    const address = wss.address();
    if (address === null || typeof address === 'string') {
      throw new Error('Expected WebSocketServer to listen on an address object');
    }
    port = (address as AddressInfo).port;
  });

  afterEach(async () => {
    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN || client.readyState === WebSocket.CONNECTING) {
        client.terminate();
      }
    }

    await closeServer(wss);
    vi.restoreAllMocks();
  });

  it('routes /speaker connections to SessionManager.speakerSocket', async () => {
    await connectClient('/speaker');

    await waitForCondition(() => manager.speakerSocket !== null);

    expect(manager.speakerSocket?.readyState).toBe(WebSocket.OPEN);
    expect(providerFactory).toHaveBeenCalledTimes(1);
  });

  it('routes non-speaker connections to SessionManager subscribers', async () => {
    const subscriber = await connectClient('/subscriber');

    await waitForCondition(() => manager.subscribers.size === 1);

    expect(manager.subscribers.size).toBe(1);
    expect(await waitForJsonMessage(subscriber, (message) => message.type === 'status')).toMatchObject({
      type: 'status',
      stage: 'relay',
      state: 'disconnected',
    });
  });

  it('dispatches valid speaker binary frames to the SessionManager audio path', async () => {
    const speaker = await connectClient('/speaker');
    await waitForCondition(() => manager.speakerSocket !== null);
    const sendAudioSpy = vi.spyOn(manager, 'sendAudioToProvider');

    speaker.send(createAudioFrame());

    await waitForCondition(() => sendAudioSpy.mock.calls.length === 1);
    expect(sendAudioSpy.mock.calls[0]?.[0]).toBeInstanceOf(Int16Array);
    expect(sendAudioSpy.mock.calls[0]?.[0]).toHaveLength(960);
  });

  it('dispatches speaker start and stop text commands to SessionManager', async () => {
    const speaker = await connectClient('/speaker');
    await waitForCondition(() => manager.speakerSocket !== null);
    const startSpy = vi.spyOn(manager, 'startSession');
    const stopSpy = vi.spyOn(manager, 'stopSession');

    speaker.send(JSON.stringify({ type: 'start', systemPrompt: 'translate now', glossaryText: 'เมตตา, mercy' }));
    await waitForCondition(() => startSpy.mock.calls.length === 1);

    expect(startSpy).toHaveBeenCalledWith({ systemPrompt: 'translate now', glossaryText: 'เมตตา, mercy' });
    expect(provider.start).toHaveBeenCalledTimes(1);

    speaker.send(JSON.stringify({ type: 'stop' }));
    await waitForCondition(() => stopSpy.mock.calls.length === 1);

    expect(stopSpy).toHaveBeenCalledTimes(1);
    expect(provider.stop).toHaveBeenCalledTimes(1);
  });

  it('rejects a second /speaker connection with error JSON and closes it', async () => {
    await connectClient('/speaker');
    await waitForCondition(() => manager.speakerSocket !== null);

    const secondSpeaker = await connectClient('/speaker');
    const errorMessage = await waitForJsonMessage(secondSpeaker, (message) => message.type === 'error');
    await waitForClose(secondSpeaker);

    expect(errorMessage).toEqual({ type: 'error', message: 'speaker already connected' });
    expect(manager.speakerSocket).not.toBeNull();
  });

  it('broadcasts provider caption events to subscribers', async () => {
    const subscriber = await connectClient('/subscriber');
    await waitForJsonMessage(subscriber, (message) => message.type === 'status');
    await connectClient('/speaker');
    await waitForCondition(() => provider.onCaption !== undefined);

    const caption: CaptionEvent = {
      type: 'caption',
      id: 'caption-1',
      text: 'Grace and peace',
      timestamp: 123,
      isFinal: true,
    };
    provider.onCaption?.(caption);

    await expect(waitForJsonMessage(subscriber, (message) => message.type === 'caption')).resolves.toEqual(caption);
  });

  it('drops malformed speaker JSON without crashing or dispatching controls', async () => {
    const speaker = await connectClient('/speaker');
    await waitForCondition(() => manager.speakerSocket !== null);
    const startSpy = vi.spyOn(manager, 'startSession');
    const stopSpy = vi.spyOn(manager, 'stopSession');

    speaker.send('{not-json');

    await waitForCondition(() => warnSpy.mock.calls.some((call: unknown[]) => String(call[0]).includes('ignored malformed speaker JSON')));
    expect(startSpy).not.toHaveBeenCalled();
    expect(stopSpy).not.toHaveBeenCalled();
    expect(speaker.readyState).toBe(WebSocket.OPEN);
  });

  it('logs and drops binary frames with the wrong type byte', async () => {
    const speaker = await connectClient('/speaker');
    await waitForCondition(() => manager.speakerSocket !== null);
    const sendAudioSpy = vi.spyOn(manager, 'sendAudioToProvider');
    const invalidFrame = createAudioFrame();
    invalidFrame[0] = 0x02;

    speaker.send(invalidFrame);

    await waitForCondition(() => warnSpy.mock.calls.some((call: unknown[]) => String(call[0]).includes('frame parse error count')));
    expect(sendAudioSpy).not.toHaveBeenCalled();
  });

  it('removes subscribers with closed readyState on the next provider broadcast', async () => {
    const subscriber = await connectClient('/subscriber');
    await waitForJsonMessage(subscriber, (message) => message.type === 'status');
    await connectClient('/speaker');
    await waitForCondition(() => provider.onCaption !== undefined);

    subscriber.terminate();
    await waitForCondition(() => subscriber.readyState !== WebSocket.OPEN);
    manager.subscribers.add(subscriber);

    provider.onCaption?.({
      type: 'caption',
      id: 'caption-closed-subscriber',
      text: 'This should not be sent to a closed socket',
      timestamp: 456,
      isFinal: false,
    });

    await waitForCondition(() => !manager.subscribers.has(subscriber));
    expect(manager.subscribers.has(subscriber)).toBe(false);
  });

  function connectClient(path: string): Promise<TrackedWebSocket> {
    const client = new WebSocket(`ws://127.0.0.1:${port}${path}`) as TrackedWebSocket;
    client.receivedMessages = [];
    client.on('message', (data) => {
      client.receivedMessages.push(rawDataToString(data));
    });
    clients.push(client);
    return waitForOpen(client).then(() => client);
  }
});

interface MockProvider extends LiveTranslationProvider {
  start: Mock<(config: ProviderConfig) => Promise<void>>;
  sendAudio: Mock<(pcmData: Int16Array) => void>;
  stop: Mock<() => Promise<void>>;
}

type TrackedWebSocket = WebSocket & {
  receivedMessages: string[];
};

function createMockProvider(): MockProvider {
  return {
    state: 'disconnected',
    start: vi.fn(async (_config: ProviderConfig) => undefined),
    sendAudio: vi.fn((_pcmData: Int16Array) => undefined),
    stop: vi.fn(async () => undefined),
  };
}

function createAudioFrame(): Buffer {
  const frame = Buffer.alloc(1925);
  frame[0] = 0x01;
  frame.writeUInt32BE(12345, 1);

  for (let index = 0; index < 960; index += 1) {
    frame.writeInt16LE(index % 32767, 5 + index * Int16Array.BYTES_PER_ELEMENT);
  }

  return frame;
}

function rawDataToString(data: RawData): string {
  if (Buffer.isBuffer(data)) {
    return data.toString('utf8');
  }

  if (Array.isArray(data)) {
    return Buffer.concat(data).toString('utf8');
  }

  return Buffer.from(data).toString('utf8');
}

function listenOnEphemeralPort(server: Server): Promise<void> {
  if (server.listening) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
    server.listen(0, '127.0.0.1');
  });
}

function closeHttpServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
}

function waitForServerListening(wss: WebSocketServer): Promise<void> {
  if (wss.address() !== null) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    wss.once('listening', resolve);
    wss.once('error', reject);
  });
}

function closeServer(wss: WebSocketServer): Promise<void> {
  return new Promise((resolve, reject) => {
    wss.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
}

function waitForOpen(ws: WebSocket): Promise<void> {
  if (ws.readyState === WebSocket.OPEN) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Timed out waiting for WebSocket open')), 1_000);
    ws.once('open', () => {
      clearTimeout(timeout);
      resolve();
    });
    ws.once('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
  });
}

function waitForClose(ws: WebSocket): Promise<void> {
  if (ws.readyState === WebSocket.CLOSED) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Timed out waiting for WebSocket close')), 1_000);
    ws.once('close', () => {
      clearTimeout(timeout);
      resolve();
    });
    ws.once('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
  });
}

async function waitForJsonMessage(
  ws: TrackedWebSocket,
  predicate: (message: Record<string, unknown>) => boolean,
): Promise<Record<string, unknown>> {
  return waitForCondition(() => {
    for (const message of ws.receivedMessages) {
      const parsed = JSON.parse(message) as Record<string, unknown>;
      if (predicate(parsed)) {
        return parsed;
      }
    }

    return undefined;
  });
}

function waitForCondition<T>(predicate: () => T | false | undefined, timeoutMs = 1_000): Promise<T> {
  const startedAt = Date.now();

  return new Promise((resolve, reject) => {
    const check = () => {
      try {
        const result = predicate();
        if (result) {
          resolve(result);
          return;
        }
      } catch (cause) {
        reject(cause);
        return;
      }

      if (Date.now() - startedAt >= timeoutMs) {
        reject(new Error('Timed out waiting for condition'));
        return;
      }

      setImmediate(check);
    };

    check();
  });
}
