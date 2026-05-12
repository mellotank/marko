export interface GlossaryEntry {
  term: string;
  translation: string;
  notes?: string;
}

export interface GlossaryParseError {
  line: number;
  message: string;
}

export interface GlossaryParseResult {
  entries: GlossaryEntry[];
  errors: GlossaryParseError[];
}

export type GlossaryFormat = 'text' | 'markdown' | 'csv';

interface RawGlossaryEntry {
  term: string;
  translation: string;
  notes?: string;
}

export function parseGlossary(text: string, format: GlossaryFormat): GlossaryParseResult {
  switch (format) {
    case 'text':
      return parseTextGlossary(text);
    case 'markdown':
      return parseMarkdownGlossary(text);
    case 'csv':
      return parseCsvGlossary(text);
  }
}

export function serializeGlossary(entries: GlossaryEntry[]): string {
  return entries
    .map((entry) => {
      const base = `${entry.term.trim()} | ${entry.translation.trim()}`;
      const notes = entry.notes?.trim();
      return notes ? `${base} | ${notes}` : base;
    })
    .join('\n');
}

function parseTextGlossary(text: string): GlossaryParseResult {
  const entries: GlossaryEntry[] = [];
  const errors: GlossaryParseError[] = [];

  splitLines(text).forEach((line, index) => {
    const lineNumber = index + 1;
    if (!line.trim()) {
      return;
    }

    const parsed = parseTextLine(line);
    if (!parsed) {
      errors.push({ line: lineNumber, message: 'missing separator' });
      return;
    }

    addValidatedEntry(entries, errors, lineNumber, parsed);
  });

  return { entries, errors };
}

function parseTextLine(line: string): RawGlossaryEntry | undefined {
  const pipeIndex = line.indexOf(' | ');
  const colonIndex = line.indexOf(' : ');

  let separatorIndex = -1;
  let separatorLength = 0;

  if (pipeIndex !== -1 && (colonIndex === -1 || pipeIndex < colonIndex)) {
    separatorIndex = pipeIndex;
    separatorLength = 3;
  } else if (colonIndex !== -1) {
    separatorIndex = colonIndex;
    separatorLength = 3;
  }

  if (separatorIndex === -1) {
    return undefined;
  }

  const term = line.slice(0, separatorIndex);
  const remainder = line.slice(separatorIndex + separatorLength);
  const notesSeparatorIndex = remainder.indexOf(' | ');

  if (notesSeparatorIndex === -1) {
    return { term, translation: remainder };
  }

  return {
    term,
    translation: remainder.slice(0, notesSeparatorIndex),
    notes: remainder.slice(notesSeparatorIndex + 3)
  };
}

function parseMarkdownGlossary(text: string): GlossaryParseResult {
  const entries: GlossaryEntry[] = [];
  const errors: GlossaryParseError[] = [];
  const lines = splitLines(text);
  let pendingTerm: { term: string; line: number } | undefined;

  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    const trimmed = line.trim();
    if (!trimmed) {
      return;
    }

    const headerTerm = parseMarkdownTermHeader(trimmed);
    if (headerTerm !== undefined) {
      if (pendingTerm) {
        errors.push({ line: pendingTerm.line, message: 'missing translation' });
      }
      pendingTerm = { term: headerTerm, line: lineNumber };
      return;
    }

    if (!pendingTerm) {
      return;
    }

    addValidatedEntry(entries, errors, pendingTerm.line, {
      term: pendingTerm.term,
      translation: trimmed
    });
    pendingTerm = undefined;
  });

  if (pendingTerm) {
    errors.push({ line: pendingTerm.line, message: 'missing translation' });
  }

  return { entries, errors };
}

function parseMarkdownTermHeader(trimmedLine: string): string | undefined {
  const boldMatch = /^\*\*(.+?)\*\*/.exec(trimmedLine);
  if (boldMatch) {
    return boldMatch[1];
  }

  const headingMatch = /^#{1,2}\s+(.+)$/.exec(trimmedLine);
  if (headingMatch) {
    return headingMatch[1];
  }

  return undefined;
}

function parseCsvGlossary(text: string): GlossaryParseResult {
  const entries: GlossaryEntry[] = [];
  const errors: GlossaryParseError[] = [];

  splitLines(text).forEach((line, index) => {
    const lineNumber = index + 1;
    if (!line.trim()) {
      return;
    }

    const columns = parseCsvLine(line);
    if (columns.length < 2) {
      errors.push({ line: lineNumber, message: 'missing translation column' });
      return;
    }

    addValidatedEntry(entries, errors, lineNumber, {
      term: columns[0],
      translation: columns[1],
      notes: columns[2]
    });
  });

  return { entries, errors };
}

function parseCsvLine(line: string): string[] {
  const columns: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    const nextCharacter = line[index + 1];

    if (character === '"') {
      if (inQuotes && nextCharacter === '"') {
        current += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (character === ',' && !inQuotes) {
      columns.push(current);
      current = '';
      continue;
    }

    current += character;
  }

  columns.push(current);
  return columns;
}

function addValidatedEntry(
  entries: GlossaryEntry[],
  errors: GlossaryParseError[],
  line: number,
  rawEntry: RawGlossaryEntry
): void {
  const term = rawEntry.term.trim();
  const translation = rawEntry.translation.trim();
  const notes = rawEntry.notes?.trim();

  if (!term) {
    errors.push({ line, message: 'empty term' });
    return;
  }

  if (!translation) {
    errors.push({ line, message: 'empty translation' });
    return;
  }

  entries.push(notes ? { term, translation, notes } : { term, translation });
}

function splitLines(text: string): string[] {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
}
