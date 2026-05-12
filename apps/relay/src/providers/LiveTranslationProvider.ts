import type { CaptionEvent, ProviderConfig, StatusEvent } from '../types.js';

export interface LiveTranslationProvider {
  readonly state: 'disconnected' | 'connecting' | 'connected' | 'error';
  start(config: ProviderConfig): Promise<void>;
  sendAudio(pcmData: Int16Array): void;
  stop(): Promise<void>;
  onCaption?: (event: CaptionEvent) => void;
  onStatus?: (event: StatusEvent) => void;
  onError?: (error: Error) => void;
}
