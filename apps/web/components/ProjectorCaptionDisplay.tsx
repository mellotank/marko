import React from 'react';

export interface ProjectorCaptionDisplayProps {
  captions: string[];
  showFallback: boolean;
}

const MAX_VISIBLE_CAPTIONS = 8;

export function ProjectorCaptionDisplay({ captions, showFallback }: ProjectorCaptionDisplayProps) {
  const visibleCaptions = captions.slice(-MAX_VISIBLE_CAPTIONS);

  return (
    <main
      aria-live="polite"
      style={{
        position: 'fixed',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'flex-end',
        overflow: 'hidden',
        boxSizing: 'border-box',
        background: '#0a0a0a',
        color: '#f8f8f2',
        padding: 'clamp(2rem, 6vw, 5rem)',
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
      }}
    >
      {showFallback ? (
        <p
          style={{
            margin: 0,
            fontSize: 'clamp(2.5rem, 5vw, 4rem)',
            fontWeight: 700,
            lineHeight: 1.12,
            color: '#f8f8f2',
            transition: 'opacity 0.3s ease'
          }}
        >
          Translation temporarily unavailable
        </p>
      ) : (
        visibleCaptions.map((caption, index) => (
          <p
            key={`${index}-${caption}`}
            style={{
              margin: '0.35em 0 0',
              fontSize: 'clamp(2.5rem, 5vw, 4rem)',
              fontWeight: 700,
              lineHeight: 1.12,
              color: '#f8f8f2',
              textWrap: 'balance',
              transition: 'opacity 0.3s ease'
            }}
          >
            {caption}
          </p>
        ))
      )}
    </main>
  );
}
