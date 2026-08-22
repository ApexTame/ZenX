import { parseSeventvEmoteUpdates } from '~/common/SeventvEmoteUpdates';
import { log } from '~/common/logger';
import type { SeventvEmoteUpdate } from '~/types/emotes';

interface SeventvEventSubscription {
  channelSlug: string;
  setId: string;
  setName: string;
  avatarUrl?: string;
  onUpdate: (update: SeventvEmoteUpdate) => void;
}

const eventUrl = 'wss://events.7tv.io/v3';
const maximumReconnectDelay = 30_000;

export function connectSeventvEmoteUpdates(subscription: SeventvEventSubscription): () => void {
  let socket: WebSocket | null = null;
  let reconnectTimer: number | null = null;
  let reconnectDelay = 1_000;
  let stopped = false;

  const connect = (): void => {
    if (stopped) return;
    socket = new WebSocket(eventUrl);

    socket.addEventListener('message', (event) => {
      if (typeof event.data !== 'string') return;

      try {
        const payload: unknown = JSON.parse(event.data);
        const envelope = payload && typeof payload === 'object' ? (payload as { op?: unknown }) : null;
        if (envelope?.op === 1) {
          socket?.send(
            JSON.stringify({
              op: 35,
              d: { type: 'emote_set.update', condition: { object_id: subscription.setId } },
            }),
          );
          reconnectDelay = 1_000;
          return;
        }
        if (envelope?.op === 4) {
          socket?.close();
          return;
        }

        parseSeventvEmoteUpdates(payload, subscription).forEach(subscription.onUpdate);
      } catch (error) {
        log.warn('Unable to read a 7TV emote update (site/kick)', error);
      }
    });

    socket.addEventListener('close', () => {
      socket = null;
      if (stopped) return;
      reconnectTimer = window.setTimeout(connect, reconnectDelay);
      reconnectDelay = Math.min(reconnectDelay * 2, maximumReconnectDelay);
    });
  };

  connect();
  return (): void => {
    stopped = true;
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    socket?.close();
    socket = null;
  };
}
