'use client';

import { useEffect, useRef, useState } from 'react';
import type { WebSocketState } from '@/lib/relay/websocketClient';
import type { CaptionEvent } from '@/types/relay';

const MAX_CAPTIONS = 8;
const FALLBACK_TIMEOUT_MS = 10_000;

export interface UseCaptionStateResult {
  captions: string[];
  showFallback: boolean;
}

export function useCaptionState(
  incomingCaption: CaptionEvent | null,
  wsState: WebSocketState
): UseCaptionStateResult {
  const [captions, setCaptions] = useState<string[]>([]);
  const [isCaptionFlowing, setIsCaptionFlowing] = useState(false);
  const seenCaptionIds = useRef<Set<string>>(new Set());
  const fallbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (fallbackTimer.current) {
        clearTimeout(fallbackTimer.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!incomingCaption?.isFinal || seenCaptionIds.current.has(incomingCaption.id)) {
      return;
    }

    seenCaptionIds.current.add(incomingCaption.id);
    setCaptions((previousCaptions) => {
      const nextCaptions = [...previousCaptions, incomingCaption.text];
      return nextCaptions.slice(-MAX_CAPTIONS);
    });
    setIsCaptionFlowing(true);

    if (fallbackTimer.current) {
      clearTimeout(fallbackTimer.current);
    }

    fallbackTimer.current = setTimeout(() => {
      setIsCaptionFlowing(false);
      fallbackTimer.current = null;
    }, FALLBACK_TIMEOUT_MS);
  }, [incomingCaption]);

  const showFallback =
    wsState === 'disconnected' ||
    wsState === 'error' ||
    (captions.length === 0 && wsState === 'connecting') ||
    !isCaptionFlowing;

  return { captions, showFallback };
}
