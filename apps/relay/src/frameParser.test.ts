import { describe, expect, it, vi } from 'vitest';

import { parseSpeakerFrame } from './frameParser.js';

const FRAME_LENGTH_BYTES = 1925;
const PCM_OFFSET_BYTES = 5;

describe('parseSpeakerFrame', () => {
  it('parses a valid speaker frame with big-endian timestamp and little-endian PCM', () => {
    const frame = buildFrame(0x01020304, [1234, -1234]);

    const parsed = parseSpeakerFrame(frame);

    expect(parsed).not.toBeNull();
    expect(parsed?.timestamp).toBe(0x01020304);
    expect(parsed?.pcm[0]).toBe(1234);
    expect(parsed?.pcm[1]).toBe(-1234);
    expect(parsed?.pcm).toBeInstanceOf(Int16Array);
  });

  it('returns a copy of PCM samples instead of aliasing the source buffer', () => {
    const frame = buildFrame(100, [42]);

    const parsed = parseSpeakerFrame(frame);
    frame.writeInt16LE(99, PCM_OFFSET_BYTES);

    expect(parsed?.pcm[0]).toBe(42);
  });

  it('rejects an unknown type marker', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const frame = buildFrame(100, [1]);
    frame[0] = 0x02;

    expect(parseSpeakerFrame(frame)).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('[frame-parser] unknown type: 0x02'));

    warn.mockRestore();
  });

  it('rejects a truncated buffer', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    expect(parseSpeakerFrame(Buffer.alloc(FRAME_LENGTH_BYTES - 1))).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('[frame-parser] invalid length: 1924'));

    warn.mockRestore();
  });

  it('rejects an oversized buffer', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    expect(parseSpeakerFrame(Buffer.alloc(FRAME_LENGTH_BYTES + 1))).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('[frame-parser] invalid length: 1926'));

    warn.mockRestore();
  });

  it('rejects an empty buffer', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    expect(parseSpeakerFrame(Buffer.alloc(0))).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('[frame-parser] invalid length: 0'));

    warn.mockRestore();
  });
});

function buildFrame(timestamp: number, samples: number[]): Buffer {
  const frame = Buffer.alloc(FRAME_LENGTH_BYTES);
  frame[0] = 0x01;
  frame.writeUInt32BE(timestamp, 1);

  samples.forEach((sample, index) => {
    frame.writeInt16LE(sample, PCM_OFFSET_BYTES + index * Int16Array.BYTES_PER_ELEMENT);
  });

  return frame;
}
