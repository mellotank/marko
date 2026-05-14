import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAudioCapture, enumerateAudioDevices, requestAudioInputPermission } from '../audioCapture';
import type { AudioCaptureCallbacks } from '../audioCapture';

function mediaDevice(overrides: Partial<MediaDeviceInfo>): MediaDeviceInfo {
  return {
    deviceId: overrides.deviceId ?? 'device-id',
    groupId: overrides.groupId ?? 'group-id',
    kind: overrides.kind ?? 'audioinput',
    label: overrides.label ?? 'Device label',
    toJSON: () => ({})
  } as MediaDeviceInfo;
}

function setMediaDevices(mediaDevices: Partial<MediaDevices>): void {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: mediaDevices
  });
}

describe('audioCapture', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('enumerates only audio input devices', async () => {
    const enumerateDevices = vi.fn().mockResolvedValue([
      mediaDevice({ deviceId: 'mic-1', kind: 'audioinput', label: 'Built-in microphone' }),
      mediaDevice({ deviceId: 'camera-1', kind: 'videoinput', label: 'Webcam' }),
      mediaDevice({ deviceId: 'mic-2', kind: 'audioinput', label: 'USB interface' })
    ]);

    setMediaDevices({ enumerateDevices });

    await expect(enumerateAudioDevices()).resolves.toMatchObject([
      { deviceId: 'mic-1', kind: 'audioinput' },
      { deviceId: 'mic-2', kind: 'audioinput' }
    ]);
    expect(enumerateDevices).toHaveBeenCalledOnce();
  });

  it('proactively requests microphone permission and releases the temporary stream', async () => {
    const stop = vi.fn();
    const getUserMedia = vi.fn().mockResolvedValue({
      getTracks: () => [{ stop }]
    });

    setMediaDevices({ getUserMedia });

    await requestAudioInputPermission();

    expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
    expect(stop).toHaveBeenCalledOnce();
  });


  it('uses audio worklet capture when the worklet module loads', async () => {
    const stop = vi.fn();
    const sourceConnect = vi.fn();
    const sourceDisconnect = vi.fn();
    const processorConnect = vi.fn();
    const processorDisconnect = vi.fn();
    const sinkConnect = vi.fn();
    const sinkDisconnect = vi.fn();
    const addModule = vi.fn().mockResolvedValue(undefined);
    let workletNode: {
      port: { onmessage: ((event: MessageEvent) => void) | null };
      connect: ReturnType<typeof vi.fn>;
      disconnect: ReturnType<typeof vi.fn>;
    } | null = null;

    const getUserMedia = vi.fn().mockResolvedValue({
      getTracks: () => [{ stop }]
    });
    const callbacks: AudioCaptureCallbacks = {
      onChunk: vi.fn(),
      onLevel: vi.fn(),
      onStateChange: vi.fn()
    };

    class MockAudioContext {
      audioWorklet = { addModule };
      destination = {};
      createMediaStreamSource = vi.fn(() => ({ connect: sourceConnect, disconnect: sourceDisconnect }));
      createGain = vi.fn(() => ({
        gain: { value: 1 },
        connect: sinkConnect,
        disconnect: sinkDisconnect
      }));
      resume = vi.fn();
      suspend = vi.fn();
      close = vi.fn();
    }

    const AudioWorkletNodeMock = vi.fn(function () {
      workletNode = {
        port: { onmessage: null },
        connect: processorConnect,
        disconnect: processorDisconnect
      };
      return workletNode;
    });

    Object.defineProperty(globalThis, 'AudioContext', {
      configurable: true,
      value: MockAudioContext
    });
    Object.defineProperty(globalThis, 'AudioWorkletNode', {
      configurable: true,
      value: AudioWorkletNodeMock
    });
    setMediaDevices({ getUserMedia });

    const controller = await createAudioCapture({ deviceId: 'mic-1' }, callbacks);

    expect(addModule).toHaveBeenCalledWith('/audioWorkletProcessor.js');
    expect(AudioWorkletNodeMock).toHaveBeenCalledWith(expect.any(MockAudioContext), 'audio-processor');
    expect(sourceConnect).toHaveBeenCalledWith(workletNode);
    expect(processorConnect).toHaveBeenCalledOnce();
    expect(sinkConnect).toHaveBeenCalledOnce();

    const data = new Int16Array(960).fill(16384);
    workletNode?.port.onmessage?.({
      data: { type: 'chunk', int16Data: data, timestamp: 123 }
    } as MessageEvent);

    expect(callbacks.onChunk).toHaveBeenCalledWith({
      sampleRate: 16000,
      channelCount: 1,
      sampleCount: 960,
      data,
      timestamp: 123
    });
    expect(callbacks.onLevel).toHaveBeenCalledWith(50);

    controller.dispose();

    expect(processorDisconnect).toHaveBeenCalledOnce();
    expect(sinkDisconnect).toHaveBeenCalledOnce();
    expect(sourceDisconnect).toHaveBeenCalledOnce();
    expect(stop).toHaveBeenCalledOnce();
  });

  it('falls back to script processor capture when the audio worklet module cannot load', async () => {
    const stop = vi.fn();
    const sourceConnect = vi.fn();
    const sourceDisconnect = vi.fn();
    const processorConnect = vi.fn();
    const processorDisconnect = vi.fn();
    const sinkConnect = vi.fn();
    const sinkDisconnect = vi.fn();
    const addModuleError = new Error("Unable to load a worklet's module.");
    const addModule = vi.fn().mockRejectedValue(addModuleError);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let scriptProcessor: {
      onaudioprocess: ((event: AudioProcessingEvent) => void) | null;
      connect: ReturnType<typeof vi.fn>;
      disconnect: ReturnType<typeof vi.fn>;
    } | null = null;

    const getUserMedia = vi.fn().mockResolvedValue({
      getTracks: () => [{ stop }]
    });
    const callbacks: AudioCaptureCallbacks = {
      onChunk: vi.fn(),
      onLevel: vi.fn(),
      onStateChange: vi.fn()
    };

    class MockAudioContext {
      audioWorklet = { addModule };
      destination = {};
      createMediaStreamSource = vi.fn(() => ({ connect: sourceConnect, disconnect: sourceDisconnect }));
      createScriptProcessor = vi.fn(() => {
        scriptProcessor = {
          onaudioprocess: null,
          connect: processorConnect,
          disconnect: processorDisconnect
        };
        return scriptProcessor;
      });
      createGain = vi.fn(() => ({
        gain: { value: 1 },
        connect: sinkConnect,
        disconnect: sinkDisconnect
      }));
      resume = vi.fn();
      suspend = vi.fn();
      close = vi.fn();
    }

    Object.defineProperty(globalThis, 'AudioContext', {
      configurable: true,
      value: MockAudioContext
    });
    setMediaDevices({ getUserMedia });

    const controller = await createAudioCapture({ deviceId: 'mic-1' }, callbacks);

    expect(addModule).toHaveBeenCalledWith('/audioWorkletProcessor.js');
    expect(warn).toHaveBeenCalledWith(
      '[audio-capture] audio_worklet_unavailable_using_script_processor',
      { error: addModuleError }
    );
    expect(sourceConnect).toHaveBeenCalledWith(scriptProcessor);
    expect(processorConnect).toHaveBeenCalledOnce();
    expect(sinkConnect).toHaveBeenCalledOnce();
    expect(callbacks.onStateChange).not.toHaveBeenCalledWith('error', expect.anything());

    const samples = new Float32Array(960).fill(0.5);
    scriptProcessor?.onaudioprocess?.({
      inputBuffer: {
        numberOfChannels: 1,
        getChannelData: () => samples
      }
    } as AudioProcessingEvent);

    expect(callbacks.onChunk).toHaveBeenCalledWith(
      expect.objectContaining({
        sampleRate: 16000,
        channelCount: 1,
        sampleCount: 960
      })
    );
    expect(callbacks.onLevel).toHaveBeenCalledWith(50);

    controller.dispose();

    expect(processorDisconnect).toHaveBeenCalledOnce();
    expect(sinkDisconnect).toHaveBeenCalledOnce();
    expect(sourceDisconnect).toHaveBeenCalledOnce();
    expect(stop).toHaveBeenCalledOnce();
  });

  it('reports permission-denied errors through the capture state callback', async () => {
    const permissionDenied = { name: 'NotAllowedError' };
    const getUserMedia = vi.fn().mockRejectedValue(permissionDenied);
    const callbacks: AudioCaptureCallbacks = {
      onChunk: vi.fn(),
      onLevel: vi.fn(),
      onStateChange: vi.fn()
    };

    setMediaDevices({ getUserMedia });

    await expect(createAudioCapture({ deviceId: 'mic-1' }, callbacks)).rejects.toBe(permissionDenied);

    expect(getUserMedia).toHaveBeenCalledWith({
      audio: {
        deviceId: { exact: 'mic-1' },
        channelCount: 1,
        sampleRate: 16000
      }
    });
    expect(callbacks.onStateChange).toHaveBeenCalledWith(
      'error',
      'Microphone permission was denied. Allow microphone access to start capture.'
    );
    expect(callbacks.onChunk).not.toHaveBeenCalled();
    expect(callbacks.onLevel).not.toHaveBeenCalled();
  });

  it('requests the default microphone when the browser has not exposed a device id yet', async () => {
    const captureError = new Error('No microphone available');
    const getUserMedia = vi.fn().mockRejectedValue(captureError);
    const callbacks: AudioCaptureCallbacks = {
      onChunk: vi.fn(),
      onLevel: vi.fn(),
      onStateChange: vi.fn()
    };

    setMediaDevices({ getUserMedia });

    await expect(createAudioCapture({ deviceId: null }, callbacks)).rejects.toBe(captureError);

    expect(getUserMedia).toHaveBeenCalledWith({
      audio: {
        channelCount: 1,
        sampleRate: 16000
      }
    });
  });

  it('requests the default microphone when enumerateDevices returns an empty device id', async () => {
    const captureError = new Error('No microphone available');
    const getUserMedia = vi.fn().mockRejectedValue(captureError);
    const callbacks: AudioCaptureCallbacks = {
      onChunk: vi.fn(),
      onLevel: vi.fn(),
      onStateChange: vi.fn()
    };

    setMediaDevices({ getUserMedia });

    await expect(createAudioCapture({ deviceId: '' }, callbacks)).rejects.toBe(captureError);

    expect(getUserMedia).toHaveBeenCalledWith({
      audio: {
        channelCount: 1,
        sampleRate: 16000
      }
    });
  });
});

// Full browser audio graph behavior still requires manual browser verification.
// These jsdom tests cover deterministic constraints, permission handling, and processor wiring.
