import { asRecord } from '~/common/objects';
import type { ChatEmote, SeventvEmoteUpdate } from '~/types/emotes';
import { log } from '~/lib/logger';

interface SeventvUpdateContext {
  channelSlug: string;
  setId: string;
  setName: string;
  avatarUrl?: string;
}

function getText(value: unknown, key: string): string | null {
  const property = asRecord(value)?.[key];
  return typeof property === 'string' && property.trim() ? property.trim() : null;
}

function parseEmote(value: unknown, context: SeventvUpdateContext): ChatEmote | null {
  const activeEmote = asRecord(value);
  const data = asRecord(activeEmote?.data);
  const id = getText(data, 'id') ?? getText(activeEmote, 'id');
  const name = getText(activeEmote, 'name');
  if (!id || !name) return null;
  const flags = activeEmote?.flags;

  return {
    id,
    name,
    imageUrl: `https://cdn.7tv.app/emote/${id}/2x.webp`,
    provider: 'seventv',
    scope: 'channel',
    setName: context.setName,
    zeroWidth: typeof flags === 'number' && (flags & 1) === 1,
    ...(context.avatarUrl ? { avatarUrl: context.avatarUrl } : {}),
  };
}

function parseChanges(
  changes: unknown,
  action: SeventvEmoteUpdate['action'],
  context: SeventvUpdateContext,
  actor: string | null,
  sequence: number,
): SeventvEmoteUpdate[] {
  if (!Array.isArray(changes)) return [];

  return changes.flatMap((rawChange, index) => {
    const change = asRecord(rawChange);
    if (!change || (typeof change.key === 'string' && !change.key.startsWith('emotes'))) return [];
    const value = action === 'removed' ? (change.old_value ?? change.value) : change.value;
    const emote = parseEmote(value, context);
    if (!emote) return [];

    return [
      {
        id: `seventv-${context.setId}-${sequence}-${action}-${emote.id}-${index}`,
        channelSlug: context.channelSlug,
        action,
        actor,
        emote,
      },
    ];
  });
}

export function parseSeventvEmoteUpdates(payload: unknown, context: SeventvUpdateContext): SeventvEmoteUpdate[] {
  const envelope = asRecord(payload);
  const dispatch = asRecord(envelope?.d);
  const body = asRecord(dispatch?.body);
  if (envelope?.op !== 0 || dispatch?.type !== 'emote_set.update' || body?.id !== context.setId) return [];

  const actor = getText(body?.actor, 'display_name') ?? getText(body?.actor, 'username');
  const sequence = typeof envelope.s === 'number' ? envelope.s : Date.now();
  return [
    ...parseChanges(body.pushed, 'added', context, actor, sequence),
    ...parseChanges(body.pulled, 'removed', context, actor, sequence),
  ];
}

interface SeventvEventSubscription {
  channelSlug: string;
  setId: string;
  setName: string;
  avatarUrl?: string;
  onUpdates: (updates: SeventvEmoteUpdate[]) => void;
  onReconnect: () => void;
  onInvalidate: () => void;
}

const eventUrl = 'wss://events.7tv.io/v3';

const maximumReconnectDelay = 30_000;

export function connectSeventvEmoteUpdates(subscription: SeventvEventSubscription): () => void {
  let socket: WebSocket | null = null;
  let reconnectTimer: number | null = null;
  let reconnectDelay = 1_000;
  let stopped = false;
  let heartbeatTimer = 0;
  let heartbeatInterval = 30_000;
  let connected = false;

  const connect = (): void => {
    if (stopped) return;
    const nextSocket = new WebSocket(eventUrl);
    socket = nextSocket;
    const resetHeartbeat = (): void => {
      window.clearTimeout(heartbeatTimer);
      heartbeatTimer = window.setTimeout(() => nextSocket.close(), heartbeatInterval * 2 + 5_000);
    };
    resetHeartbeat();

    nextSocket.addEventListener('message', (event) => {
      if (stopped || socket !== nextSocket) return;
      if (typeof event.data !== 'string') return;

      try {
        const payload: unknown = JSON.parse(event.data);
        const envelope = asRecord(payload);
        if (envelope?.op === 1) {
          const interval = asRecord(envelope.d)?.heartbeat_interval;
          if (typeof interval === 'number' && interval > 0) heartbeatInterval = interval;
          resetHeartbeat();
          nextSocket.send(
            JSON.stringify({
              op: 35,
              d: { type: 'emote_set.update', condition: { object_id: subscription.setId } },
            }),
          );
          reconnectDelay = 1_000;
          if (connected) subscription.onReconnect();
          connected = true;
          return;
        }
        if (envelope?.op === 2) {
          resetHeartbeat();
          return;
        }
        if (envelope?.op === 4 || envelope?.op === 6 || envelope?.op === 7) {
          nextSocket.close();
          return;
        }

        const updates = parseSeventvEmoteUpdates(payload, subscription);
        if (updates.length) subscription.onUpdates(updates);
        const dispatch = asRecord(envelope?.d);
        const body = asRecord(dispatch?.body);
        // Nested alias/flag edits need an authoritative snapshot rather than a guessed delta.
        if (dispatch?.type === 'emote_set.update' && body?.id === subscription.setId && body.updated) {
          subscription.onInvalidate();
        }
      } catch (error) {
        log.warn('Unable to read a 7TV emote update (site/kick)', error);
      }
    });

    nextSocket.addEventListener('error', () => {
      if (!stopped && socket === nextSocket) nextSocket.close();
    });
    nextSocket.addEventListener('close', () => {
      if (stopped || socket !== nextSocket) return;
      window.clearTimeout(heartbeatTimer);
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
    window.clearTimeout(heartbeatTimer);
    socket?.close();
    socket = null;
  };
}
