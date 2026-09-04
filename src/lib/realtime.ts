import { log } from '~/common/logger';
import type { ChatConnectionStatus } from '~/types/chat';
import type { RealtimeEvent } from '~/types/events';

const connectionTimeout = 5_000;
const recoveryInterval = 10_000;
const eventListeners = new Set<(event: RealtimeEvent, channel?: string) => void>();
const connectionListeners = new Set<(status: ChatConnectionStatus) => void>();
const connectedSockets = new Set<WebSocket>();
let nativeWebSocket: typeof WebSocket | null = null;
let wasConnected = false;

interface ChatConnectionOptions {
  chatroomId: number;
  channelId: number;
  onEvent: (event: RealtimeEvent) => void;
  onConnectionChange: (status: ChatConnectionStatus) => void;
  onRecovery: () => void;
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

function parseCentrifugoPublication(value: unknown): RealtimePublication | null {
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

function parsePusherPublication(value: unknown): RealtimePublication | null {
  const envelope = getRecord(value);
  const eventName = typeof envelope?.event === 'string' ? envelope.event : null;
  if (!eventName || eventName.startsWith('pusher:') || eventName.startsWith('pusher_internal:')) return null;

  return {
    event: { name: eventName, data: parseEventData(envelope?.data) },
    ...(typeof envelope?.channel === 'string' ? { channel: envelope.channel } : {}),
  };
}

export function parseRealtimeEvents(raw: string): RealtimePublication[] {
  const publications: RealtimePublication[] = [];
  for (const frame of raw.split('\n')) {
    if (!frame.trim()) continue;
    const value = parseJson(frame);
    const publication = parseCentrifugoPublication(value) ?? parsePusherPublication(value);
    if (publication) publications.push(publication);
  }
  return publications;
}

function isKickRealtimeSocket(socket: WebSocket): boolean {
  try {
    const url = new URL(socket.url);
    const hostname = url.hostname.toLocaleLowerCase();
    const kickRealtime =
      (hostname === 'platform.kick.com' || hostname.endsWith('.platform.kick.com')) &&
      url.pathname.includes('websocket');
    const pusherRealtime = hostname.endsWith('.pusher.com') || hostname.endsWith('.pusherapp.com');
    return url.protocol === 'wss:' && (kickRealtime || pusherRealtime);
  } catch {
    return false;
  }
}

function getConnectionStatus(): ChatConnectionStatus {
  if (connectedSockets.size) return 'connected';
  return wasConnected ? 'reconnecting' : 'connecting';
}

function publishConnectionStatus(): void {
  const status = getConnectionStatus();
  connectionListeners.forEach((listener) => listener(status));
}

function publishSocketMessage(message: MessageEvent<unknown>): void {
  if (typeof message.data !== 'string') return;
  for (const publication of parseRealtimeEvents(message.data)) {
    eventListeners.forEach((listener) => listener(publication.event, publication.channel));
  }
}

function trackRealtimeSocket(socket: WebSocket): void {
  if (!isKickRealtimeSocket(socket)) return;

  socket.addEventListener('message', publishSocketMessage);
  socket.addEventListener('open', (): void => {
    connectedSockets.add(socket);
    wasConnected = true;
    publishConnectionStatus();
    log.debug('Kick realtime socket connected (site/kick)');
  });
  socket.addEventListener('close', (): void => {
    connectedSockets.delete(socket);
    publishConnectionStatus();
  });
}

export function interceptNativeRealtimeEvents(): void {
  if (nativeWebSocket) return;

  nativeWebSocket = window.WebSocket;
  window.WebSocket = new Proxy(nativeWebSocket, {
    construct(target, argumentsList, newTarget) {
      const socket = Reflect.construct(target, argumentsList, newTarget) as WebSocket;
      trackRealtimeSocket(socket);
      return socket;
    },
  });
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

export function connectChatEvents({
  chatroomId,
  channelId,
  onEvent,
  onConnectionChange,
  onRecovery,
}: ChatConnectionOptions): () => void {
  const channels = getChatChannels(chatroomId, channelId);
  let recoveryTimer: number | null = null;
  let recoveryActive = false;
  let stopped = false;

  const clearRecoveryTimer = (): void => {
    if (recoveryTimer === null) return;
    window.clearTimeout(recoveryTimer);
    recoveryTimer = null;
  };

  const scheduleRecovery = (delay: number): void => {
    if (stopped || connectedSockets.size || recoveryTimer !== null) return;
    recoveryTimer = window.setTimeout((): void => {
      recoveryTimer = null;
      recoveryActive = true;
      onConnectionChange('reconnecting');
      onRecovery();
      scheduleRecovery(recoveryInterval);
    }, delay);
  };

  const handleConnectionChange = (status: ChatConnectionStatus): void => {
    onConnectionChange(status);
    if (status === 'connected') {
      clearRecoveryTimer();
      if (recoveryActive) onRecovery();
      recoveryActive = false;
      return;
    }
    scheduleRecovery(connectionTimeout);
  };

  const handleEvent = (event: RealtimeEvent, channel?: string): void => {
    if (!channel || channels.has(channel)) onEvent(event);
  };

  eventListeners.add(handleEvent);
  connectionListeners.add(handleConnectionChange);
  handleConnectionChange(getConnectionStatus());

  return (): void => {
    stopped = true;
    clearRecoveryTimer();
    eventListeners.delete(handleEvent);
    connectionListeners.delete(handleConnectionChange);
  };
}
