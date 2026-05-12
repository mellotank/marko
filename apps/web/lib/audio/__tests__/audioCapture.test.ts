import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAudioCapture, enumerateAudioDevices } from '../audioCapture';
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
});

// AudioContext and AudioWorklet integration require a real browser audio graph.
// These jsdom unit tests intentionally cover deterministic device enumeration and permission-denied behavior only.
