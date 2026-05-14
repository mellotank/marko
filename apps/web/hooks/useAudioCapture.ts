'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CaptureState, PCMChunk } from '@/types/audio';
import {
  createAudioCapture,
  enumerateAudioDevices,
  requestAudioInputPermission,
  type AudioCaptureController
} from '@/lib/audio/audioCapture';

export interface UseAudioCaptureResult {
  captureState: CaptureState;
  devices: MediaDeviceInfo[];
  selectedDeviceId: string | null;
  inputLevel: number;
  selectDevice(id: string): void;
  requestPermission(): Promise<void>;
  startCapture(): Promise<void>;
  stopCapture(): void;
  registerChunkHandler(handler: (chunk: PCMChunk) => void): () => void;
}

export function useAudioCapture(): UseAudioCaptureResult {
  const [captureState, setCaptureState] = useState<CaptureState>('idle');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [inputLevel, setInputLevel] = useState(0);

  const captureRef = useRef<AudioCaptureController | null>(null);
  const chunkHandlersRef = useRef(new Set<(chunk: PCMChunk) => void>());
  const selectedDeviceIdRef = useRef<string | null>(null);
  const captureStateRef = useRef<CaptureState>('idle');

  const transitionCaptureState = useCallback((state: CaptureState, message?: string) => {
    captureStateRef.current = state;
    setCaptureState(state);
    console.info('[audio-capture] state_change', { state, message });
  }, []);

  const refreshDevices = useCallback(async () => {
    try {
      const audioDevices = await enumerateAudioDevices();
      setDevices(audioDevices);

      const currentSelectedId = selectedDeviceIdRef.current;
      const currentDeviceStillPresent = audioDevices.some((device) => device.deviceId === currentSelectedId);

      if (!currentSelectedId && audioDevices[0]) {
        selectedDeviceIdRef.current = audioDevices[0].deviceId;
        setSelectedDeviceId(audioDevices[0].deviceId);
        if (captureStateRef.current === 'idle') {
          transitionCaptureState('ready');
        }
        return;
      }

      if (currentSelectedId && !currentDeviceStillPresent) {
        selectedDeviceIdRef.current = null;
        setSelectedDeviceId(null);
        transitionCaptureState('error', 'Selected audio input device is no longer available.');
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to enumerate audio input devices.';
      transitionCaptureState('error', message);
    }
  }, [transitionCaptureState]);

  useEffect(() => {
    void refreshDevices();

    navigator.mediaDevices?.addEventListener?.('devicechange', refreshDevices);

    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', refreshDevices);
      captureRef.current?.dispose();
      captureRef.current = null;
    };
  }, [refreshDevices]);

  const selectDevice = useCallback((id: string) => {
    selectedDeviceIdRef.current = id;
    setSelectedDeviceId(id);
    if (captureStateRef.current === 'idle' || captureStateRef.current === 'error') {
      transitionCaptureState('ready');
    }
  }, [transitionCaptureState]);

  const requestPermission = useCallback(async () => {
    transitionCaptureState('requesting_permission');

    try {
      await requestAudioInputPermission();
      await refreshDevices();
      if (captureStateRef.current === 'requesting_permission') {
        transitionCaptureState('ready');
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to request microphone access.';
      transitionCaptureState('error', message);
    }
  }, [refreshDevices, transitionCaptureState]);

  const startCapture = useCallback(async () => {
    const deviceId = selectedDeviceIdRef.current;
    // Some browsers hide microphone device IDs until after a getUserMedia grant.
    // A null/empty selection should therefore request the default microphone instead
    // of blocking capture before the permission prompt can appear.

    captureRef.current?.dispose();
    captureRef.current = null;
    setInputLevel(0);
    transitionCaptureState('requesting_permission');

    try {
      const capture = await createAudioCapture(
        { deviceId },
        {
          onChunk(chunk) {
            chunkHandlersRef.current.forEach((handler) => handler(chunk));
          },
          onLevel(level) {
            setInputLevel(level);
            console.info('[audio-capture] input_level', { level });
          },
          onStateChange: transitionCaptureState
        }
      );

      captureRef.current = capture;
      capture.start();
      transitionCaptureState('capturing');
    } catch {
      // createAudioCapture already emitted the descriptive error transition.
    }
  }, [transitionCaptureState]);

  const stopCapture = useCallback(() => {
    captureRef.current?.stop();
    setInputLevel(0);
    transitionCaptureState('ready');
  }, [transitionCaptureState]);

  const registerChunkHandler = useCallback((handler: (chunk: PCMChunk) => void) => {
    chunkHandlersRef.current.add(handler);

    return () => {
      chunkHandlersRef.current.delete(handler);
    };
  }, []);

  return {
    captureState,
    devices,
    selectedDeviceId,
    inputLevel,
    selectDevice,
    requestPermission,
    startCapture,
    stopCapture,
    registerChunkHandler
  };
}
