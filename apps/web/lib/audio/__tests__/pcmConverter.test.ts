import { describe, expect, it } from 'vitest';

import { float32ToInt16 } from '../pcmConverter';

describe('float32ToInt16', () => {
  it('converts silence to zero', () => {
    expect(float32ToInt16(new Float32Array([0.0]))).toEqual(new Int16Array([0]));
  });

  it('converts positive full-scale samples to the maximum Int16 value', () => {
    expect(float32ToInt16(new Float32Array([1.0]))).toEqual(new Int16Array([32767]));
  });

  it('converts negative full-scale samples to the minimum Int16 value', () => {
    expect(float32ToInt16(new Float32Array([-1.0]))).toEqual(new Int16Array([-32768]));
  });

  it('truncates half-scale samples toward zero', () => {
    expect(float32ToInt16(new Float32Array([0.5]))).toEqual(new Int16Array([16383]));
  });

  it('clamps samples above the Float32 audio range', () => {
    expect(float32ToInt16(new Float32Array([1.5]))).toEqual(new Int16Array([32767]));
  });

  it('clamps samples below the Float32 audio range', () => {
    expect(float32ToInt16(new Float32Array([-1.5]))).toEqual(new Int16Array([-32768]));
  });

  it('preserves length and returns an Int16Array', () => {
    const result = float32ToInt16(new Float32Array([-1, -0.5, 0, 0.5, 1]));

    expect(result).toBeInstanceOf(Int16Array);
    expect(result).toHaveLength(5);
    expect(Array.from(result)).toEqual([-32768, -16384, 0, 16383, 32767]);
  });

  it('uses native little-endian Int16Array storage on supported operator hosts', () => {
    // The web app targets common browser hosts on x86/ARM, where typed arrays are native little-endian.
    // Gemini PCM bytes are produced by transferring the Int16Array buffer without byte swapping.
    const probe = new Int16Array([0x1234]);
    const bytes = new Uint8Array(probe.buffer);

    expect(Array.from(bytes)).toEqual([0x34, 0x12]);
  });

  it('keeps a stereo-to-mono average in range before conversion', () => {
    const left = 1.5;
    const right = -0.5;
    const mono = (left + right) / 2;

    expect(float32ToInt16(new Float32Array([mono]))).toEqual(new Int16Array([16383]));
  });
});
