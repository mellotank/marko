import { GoogleGenAI, Modality, type LiveServerMessage } from '@google/genai';

import type { CaptionEvent, ProviderConfig, StatusEvent } from '../types.js';
import type { LiveTranslationProvider } from './LiveTranslationProvider.js';

type GeminiSession = Awaited<ReturnType<GoogleGenAI['live']['connect']>>;
type ProviderState = LiveTranslationProvider['state'];

const DEFAULT_GEMINI_MODEL = 'gemini-live-2.5-flash-preview';
const TARGET_CONTEXT_TOKENS = '20000';
const AUDIO_MIME_TYPE = 'audio/pcm;rate=16000';

export class GeminiLiveProvider implements LiveTranslationProvider {
  readonly onCaption?: (event: CaptionEvent) => void;
  readonly onStatus?: (event: StatusEvent) => void;
  readonly onError?: (error: Error) => void;

  #state: ProviderState = 'disconnected';
  #session: GeminiSession | null = null;
  #currentTurnText = '';
  #captionCounter = 0;

  constructor(callbacks: Pick<LiveTranslationProvider, 'onCaption' | 'onStatus' | 'onError'> = {}) {
    this.onCaption = callbacks.onCaption;
    this.onStatus = callbacks.onStatus;
    this.onError = callbacks.onError;
  }

  get state(): ProviderState {
    return this.#state;
  }

  async start(config: ProviderConfig): Promise<void> {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      const error = new Error('GEMINI_API_KEY is required to start GeminiLiveProvider');
      this.#transitionTo('error');
      console.error(`[gemini] connect failed: ${error.message}`);
      this.onError?.(error);
      throw error;
    }

    this.#transitionTo('connecting');

    try {
      const ai = new GoogleGenAI({ apiKey });
      const model = process.env.GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL;

      this.#session = await ai.live.connect({
        model,
        callbacks: {
          onmessage: (message) => this.#handleMessage(message),
          onerror: (event) => {
            const error = event.error instanceof Error ? event.error : new Error(String(event.message ?? 'Gemini Live error'));
            this.#transitionTo('error');
            console.error(`[gemini] session error: ${error.message}`);
            this.onError?.(error);
          },
          onclose: () => {
            this.#session = null;
            if (this.#state !== 'error') {
              this.#transitionTo('disconnected');
            }
          },
        },
        config: {
          responseModalities: [Modality.TEXT],
          systemInstruction: buildSystemInstruction(config),
          contextWindowCompression: {
            slidingWindow: {
              targetTokens: TARGET_CONTEXT_TOKENS,
            },
          },
          inputAudioTranscription: {
            languageCodes: ['th'],
          },
        },
      });

      this.#transitionTo('connected');
    } catch (cause) {
      const error = cause instanceof Error ? cause : new Error(String(cause));
      this.#transitionTo('error');
      console.error(`[gemini] connect failed: ${error.message}`);
      this.onError?.(error);
      throw error;
    }
  }

  sendAudio(pcmData: Int16Array): void {
    if (this.#state !== 'connected' || !this.#session) {
      console.warn(`[gemini] sendAudio skipped: state=${this.#state}`);
      return;
    }

    const audioBuffer = Buffer.from(pcmData.buffer, pcmData.byteOffset, pcmData.byteLength);
    this.#session.sendRealtimeInput({
      audio: {
        data: audioBuffer.toString('base64'),
        mimeType: AUDIO_MIME_TYPE,
      },
    });
  }

  async stop(): Promise<void> {
    this.#session?.close();
    this.#session = null;
    this.#currentTurnText = '';
    this.#transitionTo('disconnected');
  }

  #handleMessage(message: LiveServerMessage): void {
    if (message.goAway) {
      console.warn('[gemini] goAway received — operator restart required');
      this.#emitStatus('degraded', 'Gemini Live session asked client to reconnect');
    }

    const serverContent = message.serverContent;
    if (!serverContent) {
      return;
    }

    if (serverContent.interrupted) {
      this.#currentTurnText = '';
      console.warn('[gemini] generation interrupted');
      this.#emitStatus('degraded', 'Gemini generation interrupted');
    }

    const text = extractText(message);
    if (text.length > 0) {
      this.#currentTurnText += text;
      this.#emitCaption(this.#currentTurnText, false);
      console.info(`[gemini] caption received: final=false textLength=${this.#currentTurnText.length}`);
    }

    if (serverContent.turnComplete === true && this.#currentTurnText.length > 0) {
      this.#emitCaption(this.#currentTurnText, true);
      console.info(`[gemini] final caption emitted: textLength=${this.#currentTurnText.length}`);
      this.#currentTurnText = '';
    }
  }

  #emitCaption(text: string, isFinal: boolean): void {
    this.#captionCounter += 1;
    const event: CaptionEvent = {
      type: 'caption',
      id: `gemini-${this.#captionCounter}`,
      text,
      timestamp: Date.now(),
      isFinal,
    };
    this.onCaption?.(event);
  }

  #emitStatus(state: StatusEvent['state'], message?: string): void {
    const event: StatusEvent = {
      type: 'status',
      stage: 'provider',
      state,
      message,
      timestamp: Date.now(),
    };
    this.onStatus?.(event);
  }

  #transitionTo(nextState: ProviderState): void {
    if (this.#state === nextState) {
      return;
    }

    const previousState = this.#state;
    this.#state = nextState;
    console.info(`[gemini] state: ${previousState} → ${nextState}`);

    if (nextState !== 'connecting') {
      this.#emitStatus(nextState);
    }
  }
}

function buildSystemInstruction(config: ProviderConfig): string {
  if (!config.glossaryText?.trim()) {
    return config.systemPrompt;
  }

  return `${config.systemPrompt}

Glossary:
${config.glossaryText}`;
}

function extractText(message: LiveServerMessage): string {
  const parts = message.serverContent?.modelTurn?.parts ?? [];
  return parts
    .map((part: unknown) => {
      if (typeof part === 'object' && part !== null && 'text' in part) {
        const text = (part as { text?: unknown }).text;
        return typeof text === 'string' ? text : '';
      }

      return '';
    })
    .filter((text) => text.length > 0)
    .join('');
}
