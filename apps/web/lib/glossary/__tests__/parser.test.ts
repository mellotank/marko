import { describe, expect, it } from 'vitest';

import { parseGlossary, serializeGlossary, type GlossaryEntry } from '../parser';

describe('parseGlossary', () => {
  it('parses valid text entries and serializes them back to text', () => {
    const result = parseGlossary('grace | พระคุณ\nfaith : ความเชื่อ', 'text');

    expect(result.errors).toEqual([]);
    expect(result.entries).toEqual([
      { term: 'grace', translation: 'พระคุณ' },
      { term: 'faith', translation: 'ความเชื่อ' }
    ]);

    expect(parseGlossary(serializeGlossary(result.entries), 'text').entries).toEqual(result.entries);
  });

  it('parses valid markdown term headers and serializes them back to text', () => {
    const result = parseGlossary('**grace**\nพระคุณ\n\n## faith\nความเชื่อ\n# hope\nความหวัง', 'markdown');

    expect(result.errors).toEqual([]);
    expect(result.entries).toEqual([
      { term: 'grace', translation: 'พระคุณ' },
      { term: 'faith', translation: 'ความเชื่อ' },
      { term: 'hope', translation: 'ความหวัง' }
    ]);

    expect(parseGlossary(serializeGlossary(result.entries), 'text').entries).toEqual(result.entries);
  });

  it('parses valid CSV entries with notes and serializes them back to text', () => {
    const entries: GlossaryEntry[] = [
      { term: 'grace', translation: 'พระคุณ', notes: 'prefer church context' },
      { term: 'faith', translation: 'ความเชื่อ' }
    ];
    const result = parseGlossary('grace,พระคุณ,prefer church context\nfaith,ความเชื่อ', 'csv');

    expect(result.errors).toEqual([]);
    expect(result.entries).toEqual(entries);
    expect(parseGlossary(serializeGlossary(result.entries), 'text').entries).toEqual(entries);
  });

  it('reports a missing separator error for invalid text lines', () => {
    const result = parseGlossary('grace พระคุณ', 'text');

    expect(result.entries).toEqual([]);
    expect(result.errors).toEqual([{ line: 1, message: 'missing separator' }]);
  });

  it('reports an empty term error', () => {
    const result = parseGlossary(' | พระคุณ', 'text');

    expect(result.entries).toEqual([]);
    expect(result.errors).toEqual([{ line: 1, message: 'empty term' }]);
  });

  it('reports an empty translation error', () => {
    const result = parseGlossary('grace |   ', 'text');

    expect(result.entries).toEqual([]);
    expect(result.errors).toEqual([{ line: 1, message: 'empty translation' }]);
  });

  it('skips blank lines in every format', () => {
    expect(parseGlossary('\n\ngrace | พระคุณ\n', 'text')).toEqual({
      entries: [{ term: 'grace', translation: 'พระคุณ' }],
      errors: []
    });
    expect(parseGlossary('\n## grace\n\nพระคุณ\n', 'markdown')).toEqual({
      entries: [{ term: 'grace', translation: 'พระคุณ' }],
      errors: []
    });
    expect(parseGlossary('\n\ngrace,พระคุณ\n', 'csv')).toEqual({
      entries: [{ term: 'grace', translation: 'พระคุณ' }],
      errors: []
    });
  });

  it('handles quoted CSV fields containing commas', () => {
    const result = parseGlossary('"Alpha, Omega",พระเจ้า,"quoted, note"', 'csv');

    expect(result.errors).toEqual([]);
    expect(result.entries).toEqual([
      { term: 'Alpha, Omega', translation: 'พระเจ้า', notes: 'quoted, note' }
    ]);
  });

  it('returns both valid entries and errors for mixed input', () => {
    const result = parseGlossary('grace | พระคุณ\ninvalid line\nfaith | ', 'text');

    expect(result.entries).toEqual([{ term: 'grace', translation: 'พระคุณ' }]);
    expect(result.errors).toEqual([
      { line: 2, message: 'missing separator' },
      { line: 3, message: 'empty translation' }
    ]);
  });

  it('reports markdown headers with no following translation', () => {
    const result = parseGlossary('## grace\n\n## faith\nความเชื่อ\n# hope', 'markdown');

    expect(result.entries).toEqual([{ term: 'faith', translation: 'ความเชื่อ' }]);
    expect(result.errors).toEqual([
      { line: 1, message: 'missing translation' },
      { line: 5, message: 'missing translation' }
    ]);
  });
});
