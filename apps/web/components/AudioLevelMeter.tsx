import React from 'react';

interface AudioLevelMeterProps {
  level: number;
  active: boolean;
}

function getLevelColor(level: number): string {
  if (level > 80) {
    return '#dc2626';
  }

  if (level >= 60) {
    return '#f59e0b';
  }

  return '#16a34a';
}

export function AudioLevelMeter({ level, active }: AudioLevelMeterProps) {
  const safeLevel = active ? Math.max(0, Math.min(100, level)) : 0;
  const barColor = active ? getLevelColor(safeLevel) : '#94a3b8';

  return (
    <section aria-label="Input level" style={{ display: 'grid', gap: '0.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem' }}>
        <span style={{ fontWeight: 600 }}>Input level</span>
        <span aria-live="polite" style={{ color: '#475569', fontVariantNumeric: 'tabular-nums' }}>
          {Math.round(safeLevel)}%
        </span>
      </div>
      <div
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(safeLevel)}
        aria-label="Microphone input level"
        style={{
          width: '100%',
          height: '1rem',
          overflow: 'hidden',
          borderRadius: '999px',
          background: active ? '#e2e8f0' : '#f1f5f9'
        }}
      >
        <div
          style={{
            width: `${safeLevel}%`,
            height: '100%',
            borderRadius: '999px',
            background: barColor,
            transition: 'width 80ms linear, background-color 120ms ease'
          }}
        />
      </div>
    </section>
  );
}
