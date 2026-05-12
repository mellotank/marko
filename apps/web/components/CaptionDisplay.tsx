import React from 'react';

interface CaptionDisplayProps {
  interimCaption: string | null;
  finalCaptions: string[];
}

export function CaptionDisplay({ interimCaption, finalCaptions }: CaptionDisplayProps) {
  return (
    <section aria-label="Caption display" style={{ display: 'grid', gap: '1rem' }}>
      <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Captions</h2>
      <div
        aria-label="Interim translation"
        style={{
          border: '1px dashed #cbd5e1',
          borderRadius: '0.75rem',
          background: '#f8fafc',
          color: interimCaption ? '#475569' : '#94a3b8',
          fontStyle: 'italic',
          minHeight: '3rem',
          padding: '0.85rem'
        }}
      >
        {interimCaption || 'Waiting for interim translation…'}
      </div>

      <ol
        aria-label="Final captions"
        style={{
          border: '1px solid #e2e8f0',
          borderRadius: '0.75rem',
          display: 'grid',
          gap: '0.75rem',
          listStylePosition: 'inside',
          margin: 0,
          maxHeight: '16rem',
          overflowY: 'auto',
          padding: '0.85rem'
        }}
      >
        {finalCaptions.length > 0 ? (
          finalCaptions.map((caption, index) => (
            <li key={`${index}-${caption}`} style={{ color: '#0f172a', lineHeight: 1.5 }}>
              {caption}
            </li>
          ))
        ) : (
          <li style={{ color: '#94a3b8' }}>No final captions yet.</li>
        )}
      </ol>
    </section>
  );
}
