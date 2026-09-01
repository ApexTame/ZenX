import { log } from '~/common/logger';
import type { ChatConnectionStatus } from '~/types/chat';
import type { RealtimeEvent } from '~/types/events';

const eventListeners = new Set<(event: RealtimeEvent, channel?: string) => void>();
const connectionListeners = new Set<(status: ChatConnectionStatus) => void>();
const connectedSockets = new Set<WebSocket>();
let nativeWebSocket: typeof WebSocket | null = null;

interface ChatConnectionOptions {
  chatroomId: number;
  channelId: number;
  onEvent: (event: RealtimeEvent) => void;
  onConnectionChange: (status: ChatConnectionStatus) => void;
}

interface RealtimePublication {
  event: RealtimeEvent;
  channel?: string;
}

function getRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

function parseEventData(value: unknown): unknown {
  return typeof value === 'string' ? parseJson(value) : value;
}

function parsePublication(value: unknown): RealtimePublication | null {
  const frame = getRecord(value);
  const push = getRecord(frame?.push);
  const publication = getRecord(push?.pub);
  const wrappedData = getRecord(publication?.data);
  const tags = getRecord(publication?.tags);
  const eventName =
    typeof wrappedData?.event === 'string' ? wrappedData.event : typeof tags?.event === 'string' ? tags.event : null;
  if (!eventName) return null;

  const eventData = wrappedData && 'data' in wrappedData ? wrappedData.data : publication?.data;
  return {
    event: { name: eventName, data: parseEventData(eventData) },
    ...(typeof push?.channel === 'string' ? { channel: push.channel } : {}),
  };
}

export function parseRealtimeEvents(raw: string): RealtimePublication[] {
  const publications: RealtimePublication[] = [];
  for (const frame of raw.split('\n')) {
    if (!frame.trim()) continue;
    const publication = parsePublication(parseJson(frame));
    if (publication) publications.push(publication);
  }
  return publications;
}

function getChatChannels(chatroomId: number, channelId: number): Set<string> {
  return new Set([
    `chatrooms.${chatroomId}`,
    `chatrooms.${chatroomId}.v2`,
    `chatroom_${chatroomId}`,
    `channel_${channelId}`,
    `channel.${channelId}`,
  ]);
}

function isKickRealtimeSocket(socket: WebSocket): boolean {
  try {
    const url = new URL(socket.url);
    return url.hostname.endsWith('.platform.kick.com') && url.pathname === '/connection/websocket';
  } catch {
    return false;
  }
}

function publishConnectionStatus(status: ChatConnectionStatus): void {
  connectionListeners.forEach((listener) => listener(status));
}

function handleSocketMessage(message: MessageEvent<unknown>): void {
  if (typeof message.data !== 'string') return;
  for (const publication of parseRealtimeEvents(message.data)) {
    eventListeners.forEach((listener) => listener(publication.event, publication.channel));
  }
}

export function interceptNativeRealtimeEvents(): void {
  if (nativeWebSocket) return;

  nativeWebSocket = window.WebSocket;
  window.WebSocket = new Proxy(nativeWebSocket, {
    construct(target, argumentsList, newTarget) {
      const socket = Reflect.construct(target, argumentsList, newTarget) as WebSocket;
      if (!isKickRealtimeSocket(socket)) return socket;

      socket.addEventListener('message', handleSocketMessage);
      socket.addEventListener('open', () => {
        connectedSockets.add(socket);
        publishConnectionStatus('connected');
        log.debug('Kick realtime socket connected (site/kick)');
      });
      socket.addEventListener('close', () => {
        connectedSockets.delete(socket);
        if (!connectedSockets.size) publishConnectionStatus('reconnecting');
      });
      return socket;
    },
  });
}

export function connectChatEvents({
  chatroomId,
  channelId,
  onEvent,
  onConnectionChange,
}: ChatConnectionOptions): () => void {
  const channels = getChatChannels(chatroomId, channelId);
  const handleEvent = (event: RealtimeEvent, channel?: string): void => {
    if (!channel || channels.has(channel)) onEvent(event);
  };

  eventListeners.add(handleEvent);
  connectionListeners.add(onConnectionChange);
  onConnectionChange(connectedSockets.size ? 'connected' : 'connecting');

  return (): void => {
    eventListeners.delete(handleEvent);
    connectionListeners.delete(onConnectionChange);
  };
}
