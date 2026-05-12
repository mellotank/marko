import WebSocket from 'ws';

import type { CaptionEvent, StatusEvent } from './types.js';

export type BroadcastEvent = CaptionEvent | StatusEvent;

export function broadcast(sockets: Set<WebSocket>, event: BroadcastEvent): void {
  const payload = JSON.stringify(event);
  let removedClosedSockets = 0;

  for (const socket of sockets) {
    if (socket.readyState !== WebSocket.OPEN) {
      sockets.delete(socket);
      removedClosedSockets += 1;
      continue;
    }

    try {
      socket.send(payload);
    } catch (cause) {
      sockets.delete(socket);
      removedClosedSockets += 1;
      const message = cause instanceof Error ? cause.message : String(cause);
      console.warn(`[broadcast] removed socket after send failure: ${message}`);
    }
  }

  if (removedClosedSockets > 0) {
    console.info(`[broadcast] removed closed sockets: count=${removedClosedSockets}`);
  }
}
