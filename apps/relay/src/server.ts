import 'dotenv/config';

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';

import { WebSocketServer, type RawData } from 'ws';
import type WebSocket from 'ws';

import { parseSpeakerFrame } from './frameParser.js';
import { GeminiLiveProvider } from './providers/GeminiLiveProvider.js';
import { SessionManager, type LiveTranslationProviderFactory } from './sessionManager.js';
import type { ProviderConfig } from './types.js';

const DEFAULT_PORT = 8080;
const DEFAULT_SYSTEM_PROMPT = 'Translate Thai sermon audio to clear, concise English captions.';

export function createRelayHandlers(
  wss: WebSocketServer,
  sessionManager: SessionManager,
  providerFactory: LiveTranslationProviderFactory = () => new GeminiLiveProvider(),
): void {
  let frameParseErrorCount = 0;

  wss.on('connection', (ws, req) => {
    const path = new URL(req.url ?? '/', `ws://${req.headers.host ?? 'localhost'}`).pathname;

    if (path === '/speaker') {
      handleSpeakerConnection(ws);
      return;
    }

    handleSubscriberConnection(ws);
  });

  wss.on('error', (error) => {
    console.error(`[relay] server error: ${error.message}`);
  });

  function handleSpeakerConnection(ws: WebSocket): void {
    sessionManager.addSpeaker(ws, providerFactory);

    if (sessionManager.speakerSocket !== ws) {
      return;
    }

    console.info('[relay] speaker connected');

    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        handleSpeakerBinaryMessage(data);
        return;
      }

      void handleSpeakerTextMessage(data);
    });

    ws.on('close', () => {
      console.info('[relay] speaker disconnected');
      void sessionManager.removeSpeaker().catch((cause) => {
        const message = cause instanceof Error ? cause.message : String(cause);
        console.error(`[relay] speaker disconnect cleanup failed: ${message}`);
      });
    });
  }

  function handleSubscriberConnection(ws: WebSocket): void {
    sessionManager.addSubscriber(ws);
    console.info(`[relay] subscriber count: ${sessionManager.subscribers.size}`);

    ws.on('close', () => {
      sessionManager.removeSubscriber(ws);
      console.info(`[relay] subscriber count: ${sessionManager.subscribers.size}`);
    });
  }

  function handleSpeakerBinaryMessage(data: RawData): void {
    const frame = parseSpeakerFrame(rawDataToBuffer(data));

    if (frame === null) {
      frameParseErrorCount += 1;
      console.warn(`[relay] frame parse error count: ${frameParseErrorCount}`);
      return;
    }

    sessionManager.sendAudioToProvider(frame.pcm);
  }

  async function handleSpeakerTextMessage(data: RawData): Promise<void> {
    let message: unknown;

    try {
      message = JSON.parse(rawDataToBuffer(data).toString('utf8'));
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause);
      console.warn(`[relay] ignored malformed speaker JSON: ${detail}`);
      return;
    }

    if (!isSpeakerControlMessage(message)) {
      console.warn('[relay] ignored unknown speaker control message');
      return;
    }

    try {
      if (message.type === 'start') {
        await sessionManager.startSession(providerConfigFromStartMessage(message));
        return;
      }

      await sessionManager.stopSession();
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause);
      console.error(`[relay] speaker control failed: ${detail}`);
    }
  }
}

export function handleRelayHttpRequest(req: IncomingMessage, res: ServerResponse): void {
  const path = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`).pathname;
  const method = req.method ?? 'GET';

  if ((method === 'GET' || method === 'HEAD') && (path === '/' || path === '/healthz')) {
    const body = [
      'Marko Bravo relay is running.',
      '',
      'This port accepts WebSocket connections:',
      '- speaker: /speaker',
      '- subscribers/projector: /',
    ].join('\n');

    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
      'Cache-Control': 'no-store',
    });

    if (method === 'HEAD') {
      res.end();
      return;
    }

    res.end(body);
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
}

function startRelayServer(): void {
  const port = Number(process.env.PORT ?? DEFAULT_PORT);
  const sessionManager = new SessionManager();
  const httpServer = createServer(handleRelayHttpRequest);
  const wss = new WebSocketServer({ server: httpServer });

  createRelayHandlers(wss, sessionManager);

  httpServer.listen(port, () => {
    console.info(`[relay] listening on port ${port}`);
  });
}

function providerConfigFromStartMessage(message: StartControlMessage): ProviderConfig {
  return {
    systemPrompt: stringOrDefault(message.systemPrompt, DEFAULT_SYSTEM_PROMPT),
    glossaryText: typeof message.glossaryText === 'string' ? message.glossaryText : undefined,
  };
}

function rawDataToBuffer(data: RawData): Buffer {
  if (Buffer.isBuffer(data)) {
    return data;
  }

  if (Array.isArray(data)) {
    return Buffer.concat(data);
  }

  return Buffer.from(data);
}

function stringOrDefault(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim().length > 0 ? value : fallback;
}

function isMainModule(): boolean {
  return process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
}

type StartControlMessage = {
  type: 'start';
  systemPrompt?: unknown;
  glossaryText?: unknown;
};

type StopControlMessage = {
  type: 'stop';
};

type SpeakerControlMessage = StartControlMessage | StopControlMessage;

function isSpeakerControlMessage(message: unknown): message is SpeakerControlMessage {
  if (typeof message !== 'object' || message === null || !('type' in message)) {
    return false;
  }

  const type = (message as { type?: unknown }).type;
  return type === 'start' || type === 'stop';
}

if (isMainModule()) {
  startRelayServer();
}
