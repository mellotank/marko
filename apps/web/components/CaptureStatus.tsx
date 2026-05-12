import React from 'react';
import type { CaptureState } from '@/types/audio';
import type { WebSocketState } from '@/lib/relay/websocketClient';

interface CaptureStatusProps {
  captureState: CaptureState;
  wsState: WebSocketState;
}

const captureLabels: Record<CaptureState, string> = {
  idle: 'Idle',
  requesting_permission: 'Requesting permission…',
  ready: 'Ready',
  capturing: 'Capturing',
  error: 'Error'
};

const relayLabels: Record<WebSocketState, string> = {
  disconnected: 'Disconnected',
  connecting: 'Connecting',
  connected: 'Connected',
  reconnecting: 'Reconnecting',
  error: 'Error'
};

const stateColors: Record<CaptureState | WebSocketState, { background: string; color: string }> = {
  idle: { background: '#f1f5f9', color: '#475569' },
  disconnected: { background: '#f1f5f9', color: '#475569' },
  requesting_permission: { background: '#fef3c7', color: '#92400e' },
  connecting: { background: '#fef3c7', color: '#92400e' },
  reconnecting: { background: '#fef3c7', color: '#92400e' },
  ready: { background: '#dbeafe', color: '#1d4ed8' },
  capturing: { background: '#dcfce7', color: '#166534' },
  connected: { background: '#dcfce7', color: '#166534' },
  error: { background: '#fee2e2', color: '#991b1b' }
};

function StatusPill({ label, state }: { label: string; state: CaptureState | WebSocketState }) {
  const colors = stateColors[state];

  return (
    <div style={{ display: 'grid', gap: '0.35rem' }}>
      <span style={{ color: '#475569', fontSize: '0.85rem', fontWeight: 600 }}>{label}</span>
      <span
        style={{
          alignSelf: 'start',
          borderRadius: '999px',
          background: colors.background,
          color: colors.color,
          fontWeight: 700,
          padding: '0.35rem 0.75rem'
        }}
      >
        {label === 'Capture' ? captureLabels[state as CaptureState] : relayLabels[state as WebSocketState]}
      </span>
    </div>
  );
}

export function CaptureStatus({ captureState, wsState }: CaptureStatusProps) {
  return (
    <section
      aria-label="Capture and relay status"
      style={{
        display: 'grid',
        gap: '1rem',
        gridTemplateColumns: 'repeat(auto-fit, minmax(12rem, 1fr))'
      }}
    >
      <StatusPill label="Capture" state={captureState} />
      <StatusPill label="Relay connection" state={wsState} />
    </section>
  );
}
