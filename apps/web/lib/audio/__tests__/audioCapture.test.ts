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

// AudioContext and AudioWorklet integration require a real browser audio graph.
// These jsdom unit tests intentionally cover deterministic device enumeration and permission-denied behavior only.
