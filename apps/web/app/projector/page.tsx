'use client';

import { ProjectorCaptionDisplay } from '@/components/ProjectorCaptionDisplay';
import { useCaptionState } from '@/hooks/useCaptionState';
import { useSubscriberWebSocket } from '@/hooks/useSubscriberWebSocket';

const RELAY_URL = process.env.NEXT_PUBLIC_RELAY_URL ?? 'ws://localhost:8080';

export default function ProjectorPage() {
  const { wsState, latestCaption } = useSubscriberWebSocket(RELAY_URL);
  const { captions, showFallback } = useCaptionState(latestCaption, wsState);

  return <ProjectorCaptionDisplay captions={captions} showFallback={showFallback} />;
}
