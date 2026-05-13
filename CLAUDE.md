# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What This Is

A real-time Thai-to-English sermon translation system. Browser audio capture → WebSocket relay → Gemini Live API → projected English captions. Two apps: `apps/web` (Next.js frontend) and `apps/relay` (Node.js WebSocket relay).

## Commands

### Run all tests (both apps, from repo root)

```bash
npx vitest run
```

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

### Relay app (`apps/relay`)

```bash
cd apps/relay
npx tsx src/server.ts   # start relay on port 8080
npm test                # vitest run
```

The relay requires `GEMINI_API_KEY`. Set it via `apps/relay/.env` or shell export. `GEMINI_MODEL` overrides the default model name if the API rejects it.

## Architecture

### Data flow

```
Browser mic → AudioWorklet → PCM chunks → WebSocket (/speaker)
                                               ↓
                                        apps/relay (Node.js)
                                         ├─ frameParser.ts   (decode binary frames)
                                         ├─ sessionManager.ts (single-speaker, provider lifecycle)
                                         ├─ GeminiLiveProvider (Gemini Live API)
                                         └─ broadcast.ts     (fan-out to subscribers)
                                               ↓
                                     WebSocket (any other path)
                                   ↙              ↘
                          Operator console    Projector display
```

### Relay internals (`apps/relay/src/`)

- `server.ts` — WebSocket server entry point; routes `/speaker` → `handleSpeakerConnection`, everything else → `handleSubscriberConnection`
- `sessionManager.ts` — enforces single active speaker; manages `LiveTranslationProvider` lifecycle; exposes `addSpeaker/removeSpeaker/startSession/stopSession/sendAudioToProvider/addSubscriber`
- `frameParser.ts` — decodes the 1925-byte binary speaker frame
- `broadcast.ts` — fans out caption/status JSON events to all subscriber sockets
- `providers/LiveTranslationProvider.ts` — interface: `start(config)`, `sendAudio(pcm)`, `stop()`, callbacks `onCaption/onStatus/onError`
- `providers/GeminiLiveProvider.ts` — Gemini Live adapter; always enables `slidingWindow` compression at connect

### Session control protocol

Speaker sends JSON text frames to control the session:
- `{ type: 'start', systemPrompt?: string, glossaryText?: string }` — opens Gemini Live session
- `{ type: 'stop' }` — closes session

### Audio capture pipeline (`apps/web`)

- `public/audioWorkletProcessor.js` — off-main-thread; accumulates 960-sample frames (~60ms at 16kHz), converts Float32 → Int16, posts via `port.postMessage`
- `lib/audio/audioCapture.ts` — wraps `AudioContext` + `AudioWorkletNode`, manages stream lifecycle
- `lib/audio/pcmConverter.ts` — PCM conversion utilities
- `lib/relay/websocketClient.ts` — speaker-side: frames chunks as binary `[0x01][4-byte big-endian timestamp][1920-byte PCM Int16LE]` (1925 bytes total), exponential backoff reconnection (1s→30s)
- `lib/relay/subscriberClient.ts` — subscriber-side: receives caption/status JSON events from relay
- `hooks/useAudioCapture.ts` + `hooks/useWebSocket.ts` — React hooks wrapping the above
- `hooks/useSubscriberWebSocket.ts` + `hooks/useCaptionState.ts` — projector/operator caption consumption; `useCaptionState` deduplicates by `id`, shows only `isFinal:true` on projector, triggers `showFallback` after 10s silence or disconnect

### Frontend surfaces

- `/` redirects to `/operator`
- `/operator` — operator console: device selector, level meter, glossary editor, pipeline monitor (4-row: mic/relay/provider/broadcast), caption display (interim + final)
- `/projector` — audience display: final captions only, hardcoded fallback `"Translation temporarily unavailable"`, never shows errors or interim text

### Key types

`types/audio.ts`:
- `PCMChunk` — `{ sampleRate: 16000, channelCount: 1, sampleCount: 960, data: Int16Array, timestamp }`
- `CaptureState` — `idle | requesting_permission | ready | capturing | error`
- `WebSocketState` — `connecting | connected | reconnecting | error | closed`

`types/relay.ts`:
- `CaptionEvent` — `{ type: 'caption', id: string, text, timestamp, isFinal }`
- `StatusEvent` — `{ type: 'status', stage: 'mic'|'relay'|'provider'|'broadcast', state, message?, timestamp }`
- `SessionState` — `idle | starting | active | stopping | error`

## Important constraints

- **`apps/web/next.config.mjs`** — must stay `.mjs`, not `.ts`. Next.js 14 does not support TypeScript config files (D007).
- **No Gemini credentials in the browser** — all Gemini communication goes through the relay.
- **AudioWorklet requires secure context** — HTTPS or `localhost` only.
- **Gemini Live sessions must use context window compression** (`slidingWindow`) from the start — 60-minute sermons generate ~90k tokens.
- **Projector display must never show** raw errors, stack traces, or API error messages — audience-safe fallback text only.
- **Single active speaker** — `SessionManager` rejects second-speaker connections while one is active.

## Testing

Tests use Vitest + jsdom. Test files live in `__tests__/` subdirectories alongside source. No global setup file. The root `vitest.workspace.ts` runs both apps together.

End-to-end/Gemini behavior is verified via the manual checklist in `apps/relay/LIVE-VERIFICATION.md`.

## Project tracking

`.gsd/` — project state managed by the GSD tool: `REQUIREMENTS.md` (capability contract), `DECISIONS.md` (architecture decisions log), `PROJECT.md` (milestone plan).
