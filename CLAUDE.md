# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What This Is

A real-time Thai-to-English sermon translation system. Browser audio capture → WebSocket relay → Gemini Live API → projected English captions. Two apps: `apps/web` (Next.js frontend) and `apps/relay` (Node.js relay — not yet scaffolded).

## Commands

### Web app (`apps/web`)

```bash
cd apps/web
npm run dev      # dev server on localhost:3000
npm run build    # production build
npm run lint     # ESLint
npm test         # vitest run (single pass)
```

Run a single test file:
```bash
cd apps/web && npx vitest run lib/audio/__tests__/pcmConverter.test.ts
```

### Relay app (`apps/relay` — not yet created)

Will be a Node.js/TypeScript WebSocket server. Commands TBD when scaffolded.

## Architecture

### Data flow

```
Browser mic → AudioWorklet → PCM chunks → WebSocket (speaker socket)
                                               ↓
                                        apps/relay (Node.js)
                                               ↓
                                        Gemini Live API
                                               ↓
                                broadcast to subscribers
                                   ↙              ↘
                          Operator console    Projector display
```

### Audio capture pipeline

- `public/audioWorkletProcessor.js` — runs off-main-thread, accumulates 960-sample frames (~60ms at 16kHz), converts Float32 → Int16, posts chunks via `port.postMessage`
- `lib/audio/audioCapture.ts` — wraps `AudioContext` + `AudioWorkletNode`, manages stream lifecycle
- `lib/audio/pcmConverter.ts` — PCM conversion utilities
- `lib/relay/websocketClient.ts` — frames chunks as binary `[0x01][4-byte timestamp][1920-byte PCM]` and sends; handles exponential backoff reconnection (1s→30s)
- `hooks/useAudioCapture.ts` + `hooks/useWebSocket.ts` — React hooks wrapping the above

### Frontend surfaces

- `/` redirects to `/operator`
- `/operator` — operator console: device selector, level meter, capture status, start/stop button
- Projector display page (final captions only, audience-safe fallback) — not yet implemented

### Relay (planned, not yet scaffolded)

Will separate **speaker source socket** (sends audio, one at a time) from **subscriber sockets** (projector/operator, read-only). Relay owns Gemini API key. Translation provider is behind a `LiveTranslationProvider` interface — Gemini adapter is the first implementation.

### Key types (`types/audio.ts`)

- `PCMChunk` — `{ sampleRate: 16000, channelCount: 1, sampleCount: 960, data: Int16Array, timestamp }`
- `CaptureState` — `idle | requesting_permission | ready | capturing | error`
- `WebSocketState` — `connecting | connected | reconnecting | error | closed`

## Important constraints

- **`apps/web/next.config.mjs`** — must stay `.mjs`, not `.ts`. Next.js 14 does not support TypeScript config files (see D007 in `.gsd/DECISIONS.md`).
- **No Gemini credentials in the browser** — all Gemini communication goes through the relay.
- **AudioWorklet requires secure context** — HTTPS or localhost only.
- **Gemini Live sessions must be configured with context window compression** from the start to survive 60-minute sermons.
- **Projector display must never show** raw errors, stack traces, or API error messages — audience-safe fallback text only.

## Relay WebSocket frame format

Binary frames from speaker: `[0x01 type byte][4-byte big-endian timestamp][1920 bytes PCM Int16LE]` = 1925 bytes total.

## Testing

Tests use Vitest + jsdom. Test files live alongside source in `__tests__/` subdirectories. No global setup file is configured.

Gemini/audio behavior is verified via manual live-session checklist, not automated tests. Automated coverage targets: relay message routing, glossary parsing (text/MD/CSV), caption state transitions, provider interface contracts.

## Project tracking

`.gsd/` contains project state managed by the GSD tool: `REQUIREMENTS.md` (capability contract), `DECISIONS.md` (architecture decisions log), `PROJECT.md` (milestone plan).
