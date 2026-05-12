import WebSocket from 'ws';

import { broadcast } from './broadcast.js';
import type { ProviderConfig, SessionState, StatusEvent } from './types.js';
import type { LiveTranslationProvider } from './providers/LiveTranslationProvider.js';

export type LiveTranslationProviderFactory = () => LiveTranslationProvider;

export class SessionManager {
  speakerSocket: WebSocket | null = null;
  subscribers = new Set<WebSocket>();
  provider: LiveTranslationProvider | null = null;
  sessionState: SessionState = 'idle';

  addSpeaker(ws: WebSocket, providerFactory: LiveTranslationProviderFactory): void {
    if (this.speakerSocket !== null) {
      safeSendAndClose(ws, JSON.stringify({ type: 'error', message: 'speaker already connected' }));
      console.warn('[session] rejected second speaker connection');
      return;
    }

    this.speakerSocket = ws;
    this.provider = providerFactory();
    this.provider.onCaption = (event) => {
      console.info(`[session] caption received: final=${event.isFinal} textLength=${event.text.length}`);
      broadcast(this.subscribers, event);
    };
    this.provider.onStatus = (event) => {
      console.info(`[session] provider status: state=${event.state}`);
      broadcast(this.subscribers, event);
    };
    this.provider.onError = (error) => {
      console.error(`[session] provider error: ${error.message}`);
      this.transitionTo('error');
      broadcast(this.subscribers, this.statusEvent('error', 'provider error'));
    };

    this.transitionTo('starting');
    console.info('[session] speaker connected');
  }

  async startSession(config: ProviderConfig): Promise<void> {
    if (this.provider === null) {
      throw new Error('Cannot start session without a speaker provider');
    }

    try {
      await this.provider.start(config);
      this.transitionTo('active');
      broadcast(this.subscribers, this.statusEvent('connected'));
    } catch (cause) {
      this.transitionTo('error');
      broadcast(this.subscribers, this.statusEvent('error', 'provider start failed'));
      throw cause;
    }
  }

  async stopSession(): Promise<void> {
    const provider = this.provider;
    this.provider = null;

    if (provider !== null) {
      this.transitionTo('stopping');
      await provider.stop();
    }

    this.transitionTo('idle');
    broadcast(this.subscribers, this.statusEvent('disconnected'));
  }

  sendAudioToProvider(pcm: Int16Array): void {
    if (this.sessionState !== 'active' || this.provider === null) {
      return;
    }

    this.provider.sendAudio(pcm);
  }

  async removeSpeaker(): Promise<void> {
    const hadSpeaker = this.speakerSocket !== null;

    if (this.sessionState !== 'idle' || this.provider !== null) {
      await this.stopSession();
    }

    this.speakerSocket = null;

    if (hadSpeaker) {
      console.info('[session] speaker disconnected');
    }
  }

  addSubscriber(ws: WebSocket): void {
    this.subscribers.add(ws);
    console.info(`[session] subscriber count: ${this.subscribers.size}`);
    safeSend(ws, JSON.stringify(this.currentStatusEvent()));
  }

  removeSubscriber(ws: WebSocket): void {
    this.subscribers.delete(ws);
    console.info(`[session] subscriber count: ${this.subscribers.size}`);
  }

  private transitionTo(nextState: SessionState): void {
    if (this.sessionState === nextState) {
      return;
    }

    const previousState = this.sessionState;
    this.sessionState = nextState;
    console.info(`[session] state: ${previousState} → ${nextState}`);
  }

  private currentStatusEvent(): StatusEvent {
    return this.statusEvent(statusStateForSession(this.sessionState), `session state: ${this.sessionState}`);
  }

  private statusEvent(state: StatusEvent['state'], message?: string): StatusEvent {
    return {
      type: 'status',
      stage: 'relay',
      state,
      message,
      timestamp: Date.now(),
    };
  }
}

function statusStateForSession(sessionState: SessionState): StatusEvent['state'] {
  switch (sessionState) {
    case 'active':
      return 'connected';
    case 'error':
      return 'error';
    case 'starting':
    case 'stopping':
      return 'degraded';
    case 'idle':
      return 'disconnected';
  }
}

function safeSendAndClose(ws: WebSocket, payload: string): void {
  if (ws.readyState !== WebSocket.OPEN) {
    ws.close();
    return;
  }

  let closed = false;
  const closeOnce = () => {
    if (closed) {
      return;
    }

    closed = true;
    ws.close();
  };

  try {
    const sendExpectsCallback = ws instanceof WebSocket;
    ws.send(payload, (cause?: Error) => {
      if (cause !== undefined && cause !== null) {
        console.warn(`[session] send failed: ${cause.message}`);
      }
      closeOnce();
    });

    if (!sendExpectsCallback) {
      closeOnce();
    }
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    console.warn(`[session] send failed: ${message}`);
    closeOnce();
  }
}

function safeSend(ws: WebSocket, payload: string): void {
  if (ws.readyState !== WebSocket.OPEN) {
    return;
  }

  try {
    ws.send(payload);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    console.warn(`[session] send failed: ${message}`);
  }
}
