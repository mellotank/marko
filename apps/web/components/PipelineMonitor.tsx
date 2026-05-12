import React from 'react';
import type { CaptureState } from '@/types/audio';
import type { StatusEvent } from '@/types/relay';

export type PipelineStage = StatusEvent['stage'];
export type PipelineStageState = StatusEvent['state'];

export interface PipelineStageStatus {
  stage: PipelineStage;
  state: PipelineStageState;
  message?: string;
}

interface PipelineMonitorProps {
  captureState: CaptureState;
  stages: PipelineStageStatus[];
}

const stageLabels: Record<PipelineStage, string> = {
  mic: 'Mic',
  relay: 'Relay',
  provider: 'Gemini',
  broadcast: 'Captions'
};

const stateLabels: Record<PipelineStageState, string> = {
  connected: 'Connected',
  degraded: 'Degraded',
  error: 'Error',
  disconnected: 'Disconnected'
};

const stateColors: Record<PipelineStageState, { dot: string; background: string; color: string }> = {
  connected: { dot: '#16a34a', background: '#dcfce7', color: '#166534' },
  degraded: { dot: '#f59e0b', background: '#fef3c7', color: '#92400e' },
  error: { dot: '#dc2626', background: '#fee2e2', color: '#991b1b' },
  disconnected: { dot: '#94a3b8', background: '#f1f5f9', color: '#475569' }
};

function captureStateToPipelineState(captureState: CaptureState): PipelineStageState {
  switch (captureState) {
    case 'requesting_permission':
      return 'degraded';
    case 'capturing':
      return 'connected';
    case 'error':
      return 'error';
    case 'idle':
    case 'ready':
      return 'disconnected';
  }
}

function defaultMessage(stage: PipelineStage, state: PipelineStageState): string {
  if (stage === 'mic' && state === 'degraded') {
    return 'Waiting for microphone permission';
  }

  if (stage === 'mic' && state === 'connected') {
    return 'Audio capture active';
  }

  return stateLabels[state];
}

export function PipelineMonitor({ captureState, stages }: PipelineMonitorProps) {
  const stageByName = new Map<PipelineStage, PipelineStageStatus>(stages.map((stage) => [stage.stage, stage]));
  const rows: PipelineStageStatus[] = (['mic', 'relay', 'provider', 'broadcast'] as PipelineStage[]).map((stage) => {
    if (stage === 'mic') {
      const state = captureStateToPipelineState(captureState);
      return { stage, state, message: defaultMessage(stage, state) };
    }

    return stageByName.get(stage) ?? { stage, state: 'disconnected', message: 'No status received yet' };
  });

  return (
    <section aria-label="Pipeline monitor" style={{ display: 'grid', gap: '0.75rem' }}>
      <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Pipeline monitor</h2>
      <div style={{ display: 'grid', gap: '0.75rem' }}>
        {rows.map((row) => {
          const colors = stateColors[row.state];

          return (
            <article
              key={row.stage}
              aria-label={`${stageLabels[row.stage]} stage`}
              style={{
                border: '1px solid #e2e8f0',
                borderRadius: '0.85rem',
                background: '#ffffff',
                display: 'grid',
                gap: '0.75rem',
                padding: '1rem'
              }}
            >
              <div style={{ alignItems: 'center', display: 'flex', gap: '0.5rem', justifyContent: 'space-between' }}>
                <h3 style={{ margin: 0, fontSize: '1rem' }}>{stageLabels[row.stage]}</h3>
                <span
                  aria-label={`${stageLabels[row.stage]} ${stateLabels[row.state]}`}
                  style={{
                    borderRadius: '999px',
                    background: colors.background,
                    color: colors.color,
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    padding: '0.25rem 0.55rem'
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      background: colors.dot,
                      borderRadius: '999px',
                      display: 'inline-block',
                      height: '0.55rem',
                      marginRight: '0.35rem',
                      width: '0.55rem'
                    }}
                  />
                  {stateLabels[row.state]}
                </span>
              </div>
              <p style={{ margin: 0, color: '#475569' }}>{row.message ?? defaultMessage(row.stage, row.state)}</p>
            </article>
          );
        })}
      </div>
    </section>
  );
}
