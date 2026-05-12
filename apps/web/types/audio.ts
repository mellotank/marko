export interface AudioStatusEvent {
  type: 'permission_granted' | 'permission_denied' | 'capture_started' | 'capture_stopped' | 'error';
  deviceId: string;
  deviceLabel: string;
  inputLevel: number;
  message?: string;
  timestamp: number;
}

export interface PCMChunk {
  sampleRate: 16000;
  channelCount: 1;
  sampleCount: 960;
  data: Int16Array;
  timestamp: number;
}

export type CaptureState = 'idle' | 'requesting_permission' | 'ready' | 'capturing' | 'error';
