export interface CaptionEvent {
  type: 'caption';
  id: string;
  text: string;
  timestamp: number;
  isFinal: boolean;
}

export interface StatusEvent {
  type: 'status';
  stage: 'mic' | 'relay' | 'provider' | 'broadcast';
  state: 'connected' | 'disconnected' | 'error' | 'degraded';
  message?: string;
  timestamp: number;
}

export type SessionState = 'idle' | 'starting' | 'active' | 'stopping' | 'error';
