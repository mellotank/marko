"use client";

import { useEffect, useMemo, useState } from 'react';
import { AudioLevelMeter } from '@/components/AudioLevelMeter';
import { CaptionDisplay } from '@/components/CaptionDisplay';
import { CaptureStatus } from '@/components/CaptureStatus';
import { DeviceSelector } from '@/components/DeviceSelector';
import { GlossaryEditor } from '@/components/GlossaryEditor';
import { PipelineMonitor, type PipelineStageStatus } from '@/components/PipelineMonitor';
import { useAudioCapture } from '@/hooks/useAudioCapture';
import { useSubscriberWebSocket } from '@/hooks/useSubscriberWebSocket';
import { useSpeakerWebSocket } from '@/hooks/useWebSocket';
import type { CaptureState } from '@/types/audio';
import type { StatusEvent } from '@/types/relay';

const RELAY_URL = process.env.NEXT_PUBLIC_RELAY_URL ?? 'ws://localhost:8080';
const PIPELINE_STAGES: StatusEvent['stage'][] = ['mic', 'relay', 'provider', 'broadcast'];

function captureStateToPipelineStage(captureState: CaptureState): PipelineStageStatus {
  switch (captureState) {
    case 'requesting_permission':
      return { stage: 'mic', state: 'degraded', message: 'Waiting for microphone permission' };
    case 'capturing':
      return { stage: 'mic', state: 'connected', message: 'Audio capture active' };
    case 'error':
      return { stage: 'mic', state: 'error', message: 'Microphone capture error' };
    case 'idle':
    case 'ready':
      return { stage: 'mic', state: 'disconnected', message: 'Microphone capture idle' };
  }
}

export default function OperatorPage() {
  const {
    captureState,
    devices,
    selectedDeviceId,
    inputLevel,
    selectDevice,
    requestPermission,
    startCapture,
    stopCapture,
    registerChunkHandler
  } = useAudioCapture();
  const { wsState, sendChunk, sendCommand } = useSpeakerWebSocket(RELAY_URL);
  const { latestCaption, latestStatus, wsState: subscriberWsState } = useSubscriberWebSocket(RELAY_URL);

  const [glossaryText, setGlossaryText] = useState<string | null>('');
  const [interimCaption, setInterimCaption] = useState<string | null>(null);
  const [finalCaptions, setFinalCaptions] = useState<string[]>([]);
  const [latestStageStatuses, setLatestStageStatuses] = useState<Partial<Record<StatusEvent['stage'], PipelineStageStatus>>>({});

  useEffect(() => {
    return registerChunkHandler((chunk) => {
      sendChunk(chunk);
    });
  }, [registerChunkHandler, sendChunk]);

  useEffect(() => {
    if (!latestCaption) {
      return;
    }

    if (latestCaption.isFinal) {
      setFinalCaptions((captions) => [...captions, latestCaption.text]);
      setInterimCaption(null);
      return;
    }

    setInterimCaption(latestCaption.text);
  }, [latestCaption]);

  useEffect(() => {
    if (!latestStatus) {
      return;
    }

    setLatestStageStatuses((statuses) => ({
      ...statuses,
      [latestStatus.stage]: {
        stage: latestStatus.stage,
        state: latestStatus.state,
        message: latestStatus.message
      }
    }));
  }, [latestStatus]);

  const pipelineStages = useMemo<PipelineStageStatus[]>(() => {
    return PIPELINE_STAGES.map((stage) => {
      if (stage === 'mic') {
        return captureStateToPipelineStage(captureState);
      }

      return latestStageStatuses[stage] ?? {
        stage,
        state: 'disconnected',
        message: 'No status received yet'
      };
    });
  }, [captureState, latestStageStatuses]);

  const isCapturing = captureState === 'capturing';
  const startDisabled = glossaryText === null || captureState === 'requesting_permission' || captureState === 'error';
  const controlsDisabled = isCapturing ? false : startDisabled;
  const permissionDisabled = isCapturing || captureState === 'requesting_permission';

  const handleSessionControl = async () => {
    if (isCapturing) {
      stopCapture();
      sendCommand('stop');
      console.info('[operator] session stop command sent');
      return;
    }

    sendCommand('start', { glossaryText: glossaryText || undefined });
    console.info('[operator] session start command sent', { hasGlossary: Boolean(glossaryText) });
    await startCapture();
  };

  return (
    <main
      style={{
        minHeight: '100vh',
        background: '#f8fafc',
        color: '#0f172a',
        padding: '3rem 1rem'
      }}
    >
      <section
        style={{
          width: '100%',
          maxWidth: '56rem',
          margin: '0 auto',
          border: '1px solid #e2e8f0',
          borderRadius: '1rem',
          background: '#ffffff',
          boxShadow: '0 20px 45px rgba(15, 23, 42, 0.08)',
          padding: '2rem',
          display: 'grid',
          gap: '1.5rem'
        }}
      >
        <div>
          <p style={{ margin: '0 0 0.5rem', color: '#475569', fontWeight: 600 }}>Speaker relay</p>
          <h1 style={{ margin: 0, fontSize: 'clamp(2rem, 5vw, 3rem)', lineHeight: 1 }}>Operator Console</h1>
          <p style={{ margin: '0.75rem 0 0', color: '#475569' }}>
            Subscriber monitor: {subscriberWsState}
          </p>
        </div>

        <DeviceSelector
          devices={devices}
          selectedDeviceId={selectedDeviceId}
          onSelect={selectDevice}
          disabled={isCapturing || captureState === 'requesting_permission'}
        />

        <button
          type="button"
          onClick={() => void requestPermission()}
          disabled={permissionDisabled}
          style={{
            border: '1px solid #2563eb',
            borderRadius: '0.75rem',
            background: permissionDisabled ? '#f1f5f9' : '#eff6ff',
            color: permissionDisabled ? '#94a3b8' : '#1d4ed8',
            cursor: permissionDisabled ? 'not-allowed' : 'pointer',
            fontSize: '0.95rem',
            fontWeight: 700,
            padding: '0.75rem 1rem'
          }}
        >
          Grant microphone access
        </button>

        <GlossaryEditor onGlossaryChange={setGlossaryText} />

        <AudioLevelMeter level={inputLevel} active={isCapturing} />
        <CaptureStatus captureState={captureState} wsState={wsState} />

        <button
          type="button"
          onClick={() => void handleSessionControl()}
          disabled={controlsDisabled}
          style={{
            border: 0,
            borderRadius: '0.75rem',
            background: controlsDisabled ? '#cbd5e1' : isCapturing ? '#dc2626' : '#2563eb',
            color: '#ffffff',
            cursor: controlsDisabled ? 'not-allowed' : 'pointer',
            fontSize: '1rem',
            fontWeight: 700,
            padding: '0.9rem 1.25rem'
          }}
        >
          {isCapturing ? 'Stop Session' : 'Start Session'}
        </button>

        <PipelineMonitor captureState={captureState} stages={pipelineStages} />
        <CaptionDisplay interimCaption={interimCaption} finalCaptions={finalCaptions} />
      </section>
    </main>
  );
}
