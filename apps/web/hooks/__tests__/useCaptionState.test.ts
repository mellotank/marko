import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCaptionState } from '../useCaptionState';
import type { WebSocketState } from '@/lib/relay/websocketClient';
import type { CaptionEvent } from '@/types/relay';

function caption(overrides: Partial<CaptionEvent> = {}): CaptionEvent {
  return {
    type: 'caption',
    id: 'caption-1',
    text: 'Grace and peace',
    timestamp: 1,
    isFinal: true,
    ...overrides
  };
}

function renderCaptionState(
  initialCaption: CaptionEvent | null = null,
  initialWsState: WebSocketState = 'disconnected'
) {
  return renderHook(
    ({ incomingCaption, wsState }) => useCaptionState(incomingCaption, wsState),
    {
      initialProps: {
        incomingCaption: initialCaption,
        wsState: initialWsState
      }
    }
  );
}

describe('useCaptionState', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts with empty captions and fallback visible before a connection is established', () => {
    const { result } = renderCaptionState();

    expect(result.current.captions).toEqual([]);
    expect(result.current.showFallback).toBe(true);
  });

  it('adds final captions to the buffer and hides fallback', () => {
    const { result, rerender } = renderCaptionState(null, 'connected');

    rerender({ incomingCaption: caption(), wsState: 'connected' });

    expect(result.current.captions).toEqual(['Grace and peace']);
    expect(result.current.showFallback).toBe(false);
  });

  it('ignores interim captions', () => {
    const { result, rerender } = renderCaptionState(caption(), 'connected');

    rerender({
      incomingCaption: caption({ id: 'caption-2', text: 'Interim words', isFinal: false }),
      wsState: 'connected'
    });

    expect(result.current.captions).toEqual(['Grace and peace']);
    expect(result.current.showFallback).toBe(false);
  });

  it('drops duplicate final captions by id', () => {
    const { result, rerender } = renderCaptionState(caption(), 'connected');

    rerender({
      incomingCaption: caption({ text: 'Duplicate text should not display' }),
      wsState: 'connected'
    });

    expect(result.current.captions).toEqual(['Grace and peace']);
  });

  it('keeps a rolling FIFO buffer of at most 8 final captions', () => {
    const { result, rerender } = renderCaptionState(null, 'connected');

    for (let index = 1; index <= 9; index += 1) {
      rerender({
        incomingCaption: caption({
          id: `caption-${index}`,
          text: `Caption ${index}`,
          timestamp: index
        }),
        wsState: 'connected'
      });
    }

    expect(result.current.captions).toEqual([
      'Caption 2',
      'Caption 3',
      'Caption 4',
      'Caption 5',
      'Caption 6',
      'Caption 7',
      'Caption 8',
      'Caption 9'
    ]);
  });

  it('shows fallback after 10 seconds without a new final caption', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderCaptionState(null, 'connected');

    rerender({ incomingCaption: caption(), wsState: 'connected' });
    expect(result.current.showFallback).toBe(false);

    act(() => {
      vi.advanceTimersByTime(10_000);
    });

    expect(result.current.showFallback).toBe(true);
  });

  it('resets the fallback timer when new final captions arrive', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderCaptionState(null, 'connected');

    rerender({ incomingCaption: caption({ id: 'caption-1' }), wsState: 'connected' });
    act(() => {
      vi.advanceTimersByTime(9_000);
    });

    rerender({ incomingCaption: caption({ id: 'caption-2' }), wsState: 'connected' });
    act(() => {
      vi.advanceTimersByTime(9_999);
    });

    expect(result.current.showFallback).toBe(false);

    act(() => {
      vi.advanceTimersByTime(1);
    });

    expect(result.current.showFallback).toBe(true);
  });

  it('shows fallback immediately when the websocket is in error state', () => {
    const { result, rerender } = renderCaptionState(caption(), 'connected');

    rerender({ incomingCaption: caption(), wsState: 'error' });

    expect(result.current.captions).toEqual(['Grace and peace']);
    expect(result.current.showFallback).toBe(true);
  });

  it('shows fallback immediately when the websocket is disconnected', () => {
    const { result, rerender } = renderCaptionState(caption(), 'connected');

    rerender({ incomingCaption: caption(), wsState: 'disconnected' });

    expect(result.current.captions).toEqual(['Grace and peace']);
    expect(result.current.showFallback).toBe(true);
  });

  it('keeps fallback hidden when connected with recent final captions', () => {
    const { result } = renderCaptionState(caption(), 'connected');

    expect(result.current.captions).toEqual(['Grace and peace']);
    expect(result.current.showFallback).toBe(false);
  });
});
