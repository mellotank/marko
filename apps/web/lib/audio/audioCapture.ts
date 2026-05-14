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

    const source = audioContext.createMediaStreamSource(stream);
    const processor = await createAudioProcessor(audioContext, callbacks);

    source.connect(processor.input);
    processor.connect();

    return {
      start(): void {
        void audioContext?.resume();
      },
      stop(): void {
        void audioContext?.suspend();
      },
      dispose(): void {
        processor.dispose();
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

interface AudioProcessorConnection {
  input: AudioNode;
  connect(): void;
  dispose(): void;
}

async function createAudioProcessor(
  audioContext: AudioContext,
  callbacks: AudioCaptureCallbacks
): Promise<AudioProcessorConnection> {
  try {
    await audioContext.audioWorklet.addModule('/audioWorkletProcessor.js');

    const processorNode = new AudioWorkletNode(audioContext, 'audio-processor');
    const silentSink = createSilentSink(audioContext);

    processorNode.port.onmessage = (event: MessageEvent<AudioProcessorChunkMessage>) => {
      if (event.data.type !== 'chunk') return;

      const data = event.data.int16Data ?? event.data.data;
      if (!data) return;

      emitPcmChunk(data, event.data.timestamp ?? performance.now(), callbacks);
    };

    return {
      input: processorNode,
      connect(): void {
        processorNode.connect(silentSink);
        silentSink.connect(audioContext.destination);
      },
      dispose(): void {
        processorNode.port.onmessage = null;
        processorNode.disconnect();
        silentSink.disconnect();
      }
    };
  } catch (error) {
    console.warn('[audio-capture] audio_worklet_unavailable_using_script_processor', { error });
    return createScriptProcessorAudioProcessor(audioContext, callbacks);
  }
}

function createScriptProcessorAudioProcessor(
  audioContext: AudioContext,
  callbacks: AudioCaptureCallbacks
): AudioProcessorConnection {
  const processorNode = audioContext.createScriptProcessor(4096, 1, 1);
  const silentSink = createSilentSink(audioContext);
  const buffer = new Float32Array(960);
  let bufferIndex = 0;

  processorNode.onaudioprocess = (event) => {
    const inputBuffer = event.inputBuffer;
    const channel0 = inputBuffer.getChannelData(0);
    const channel1 = inputBuffer.numberOfChannels > 1 ? inputBuffer.getChannelData(1) : null;

    for (let i = 0; i < channel0.length; i += 1) {
      buffer[bufferIndex] = channel1 ? (channel0[i] + channel1[i]) / 2 : channel0[i];
      bufferIndex += 1;

      if (bufferIndex === buffer.length) {
        emitPcmChunk(float32ToInt16(buffer), performance.now(), callbacks);
        bufferIndex = 0;
      }
    }
  };

  return {
    input: processorNode,
    connect(): void {
      processorNode.connect(silentSink);
      silentSink.connect(audioContext.destination);
    },
    dispose(): void {
      processorNode.onaudioprocess = null;
      processorNode.disconnect();
      silentSink.disconnect();
    }
  };
}

function createSilentSink(audioContext: AudioContext): GainNode {
  const sink = audioContext.createGain();
  sink.gain.value = 0;
  return sink;
}

function float32ToInt16(samples: Float32Array): Int16Array {
  const int16 = new Int16Array(samples.length);

  for (let i = 0; i < samples.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    int16[i] = sample < 0 ? sample * 32768 : sample * 32767;
  }

  return int16;
}

function emitPcmChunk(data: Int16Array, timestamp: number, callbacks: AudioCaptureCallbacks): void {
  const chunk: PCMChunk = {
    sampleRate: 16000,
    channelCount: 1,
    sampleCount: 960,
    data,
    timestamp
  };

  callbacks.onChunk(chunk);
  callbacks.onLevel(calculateRmsLevel(data));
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
