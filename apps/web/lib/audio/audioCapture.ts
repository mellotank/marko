import type { CaptureState, PCMChunk } from '@/types/audio';

export interface AudioCaptureConfig {
  deviceId: string | null;
}

export interface AudioCaptureCallbacks {
  onChunk(chunk: PCMChunk): void;
  onLevel(level: number): void;
  onStateChange(state: CaptureState, message?: string): void;
}

export interface AudioCaptureController {
  start(): void;
  stop(): void;
  dispose(): void;
}

interface AudioProcessorChunkMessage {
  type: 'chunk';
  int16Data?: Int16Array;
  data?: Int16Array;
  timestamp?: number;
}

export async function enumerateAudioDevices(): Promise<MediaDeviceInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) {
    return [];
  }

  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((device) => device.kind === 'audioinput');
}

export async function requestAudioInputPermission(): Promise<void> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone capture is not supported in this browser.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  stream.getTracks().forEach((track) => track.stop());
}

export async function createAudioCapture(
  config: AudioCaptureConfig,
  callbacks: AudioCaptureCallbacks
): Promise<AudioCaptureController> {
  let stream: MediaStream | null = null;
  let audioContext: AudioContext | null = null;

  try {
    const audioConstraints: MediaTrackConstraints = {
      channelCount: 1,
      sampleRate: 16000
    };

    if (config.deviceId) {
      audioConstraints.deviceId = { exact: config.deviceId };
    }

    stream = await navigator.mediaDevices.getUserMedia({
      audio: audioConstraints
    });

    audioContext = new AudioContext({ sampleRate: 16000 });
    await audioContext.audioWorklet.addModule('/audioWorkletProcessor.js');

    const source = audioContext.createMediaStreamSource(stream);
    const processorNode = new AudioWorkletNode(audioContext, 'audio-processor');

    processorNode.port.onmessage = (event: MessageEvent<AudioProcessorChunkMessage>) => {
      if (event.data.type !== 'chunk') return;

      const data = event.data.int16Data ?? event.data.data;
      if (!data) return;

      const chunk: PCMChunk = {
        sampleRate: 16000,
        channelCount: 1,
        sampleCount: 960,
        data,
        timestamp: event.data.timestamp ?? performance.now()
      };

      callbacks.onChunk(chunk);
      callbacks.onLevel(calculateRmsLevel(data));
    };

    source.connect(processorNode);

    return {
      start(): void {
        void audioContext?.resume();
      },
      stop(): void {
        void audioContext?.suspend();
      },
      dispose(): void {
        processorNode.port.onmessage = null;
        processorNode.disconnect();
        source.disconnect();
        stream?.getTracks().forEach((track) => track.stop());
        void audioContext?.close();
      }
    };
  } catch (error) {
    stream?.getTracks().forEach((track) => track.stop());
    void audioContext?.close();

    const message = describeCaptureError(error);
    callbacks.onStateChange('error', message);
    throw error;
  }
}

function calculateRmsLevel(samples: Int16Array): number {
  if (samples.length === 0) return 0;

  let sumSquares = 0;
  for (const sample of samples) {
    const normalized = sample / 32768;
    sumSquares += normalized * normalized;
  }

  return Math.min(100, Math.round(Math.sqrt(sumSquares / samples.length) * 100));
}

function describeCaptureError(error: unknown): string {
  if (isNamedError(error, 'NotAllowedError')) {
    return 'Microphone permission was denied. Allow microphone access to start capture.';
  }

  if (error instanceof Error && error.message) {
    return error.message;
  }

  return 'Unable to start audio capture.';
}

function isNamedError(error: unknown, name: string): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === name;
}
