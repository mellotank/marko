'use client';

import React, { useMemo, useState } from 'react';
import {
  parseGlossary,
  serializeGlossary,
  type GlossaryFormat,
  type GlossaryParseResult
} from '@/lib/glossary/parser';

interface GlossaryEditorProps {
  onGlossaryChange(text: string | null): void;
  initialText?: string;
  initialFormat?: GlossaryFormat;
}

const formatLabels: Record<GlossaryFormat, string> = {
  text: 'Text',
  markdown: 'Markdown',
  csv: 'CSV'
};

export function GlossaryEditor({ onGlossaryChange, initialText = '', initialFormat = 'text' }: GlossaryEditorProps) {
  const [text, setText] = useState(initialText);
  const [format, setFormat] = useState<GlossaryFormat>(initialFormat);
  const [parseResult, setParseResult] = useState<GlossaryParseResult | null>(null);

  const summary = useMemo(() => {
    if (!parseResult) {
      return 'Glossary not parsed yet.';
    }

    if (parseResult.errors.length > 0) {
      return `${parseResult.errors.length} parse ${parseResult.errors.length === 1 ? 'error' : 'errors'}`;
    }

    return `${parseResult.entries.length} ${parseResult.entries.length === 1 ? 'entry' : 'entries'} ready`;
  }, [parseResult]);

  const handleParse = () => {
    const result = parseGlossary(text, format);
    setParseResult(result);
    console.info('[glossary] parse error count', { count: result.errors.length, format });

    if (result.errors.length > 0) {
      onGlossaryChange(null);
      return;
    }

    onGlossaryChange(serializeGlossary(result.entries));
  };

  return (
    <section aria-label="Glossary editor" style={{ display: 'grid', gap: '1rem' }}>
      <div style={{ display: 'grid', gap: '0.35rem' }}>
        <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Glossary</h2>
        <p style={{ margin: 0, color: '#475569' }}>
          Load Thai terms, preferred English translations, and optional notes before starting a session.
        </p>
      </div>

      <label style={{ display: 'grid', gap: '0.5rem' }}>
        <span style={{ fontWeight: 600 }}>Glossary format</span>
        <select
          value={format}
          onChange={(event) => setFormat(event.target.value as GlossaryFormat)}
          style={{
            width: '100%',
            border: '1px solid #cbd5e1',
            borderRadius: '0.5rem',
            padding: '0.75rem',
            fontSize: '1rem'
          }}
        >
          {(Object.keys(formatLabels) as GlossaryFormat[]).map((option) => (
            <option key={option} value={option}>
              {formatLabels[option]}
            </option>
          ))}
        </select>
      </label>

      <label style={{ display: 'grid', gap: '0.5rem' }}>
        <span style={{ fontWeight: 600 }}>Glossary content</span>
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={8}
          placeholder="คำศัพท์ | Preferred translation | Optional note"
          style={{
            width: '100%',
            border: '1px solid #cbd5e1',
            borderRadius: '0.75rem',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
            fontSize: '0.95rem',
            lineHeight: 1.5,
            padding: '0.85rem',
            resize: 'vertical'
          }}
        />
      </label>

      <button
        type="button"
        onClick={handleParse}
        style={{
          justifySelf: 'start',
          border: 0,
          borderRadius: '0.75rem',
          background: '#2563eb',
          color: '#ffffff',
          cursor: 'pointer',
          fontSize: '1rem',
          fontWeight: 700,
          padding: '0.75rem 1rem'
        }}
      >
        Parse glossary
      </button>

      <div
        role="status"
        aria-live="polite"
        style={{
          border: '1px solid #e2e8f0',
          borderRadius: '0.75rem',
          background: '#f8fafc',
          padding: '0.85rem'
        }}
      >
        <p style={{ margin: 0, color: parseResult?.errors.length ? '#991b1b' : '#166534', fontWeight: 700 }}>{summary}</p>
        {parseResult && parseResult.errors.length > 0 ? (
          <ul style={{ margin: '0.75rem 0 0', paddingLeft: '1.25rem', color: '#991b1b' }}>
            {parseResult.errors.map((error) => (
              <li key={`${error.line}-${error.message}`}>
                Line {error.line}: {error.message}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
