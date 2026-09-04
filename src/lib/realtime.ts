import { log } from '~/common/logger';
import { createChatMessageArbiter } from '~/lib/chatMessageArbiter';
import { getConfirmedReactChatMessage } from '~/lib/kickReactChat';
import type { ConfirmedReactChatMessage } from '~/lib/kickReactChat';
import type { ChatConnectionStatus } from '~/types/chat';
import type { RealtimeEvent } from '~/types/events';

const pusherUrl = 'wss://ws-us2.pusher.com/app/32cbd69e4b950bf97679?protocol=7&client=js&version=8.4.0-rc2&flash=false';
const connectionTimeout = 5_000;
const recoveryInterval = 10_000;
const maximumReconnectDelay = 30_000;
const maximumNativeSnapshotMessages = 2_000;
const eventListeners = new Set<(event: RealtimeEvent, channel?: string) => void>();
const connectionListeners = new Set<(status: ChatConnectionStatus) => void>();
const connectedSockets = new Set<WebSocket>();
const nativeMessageSnapshots = new Map<string, ConfirmedReactChatMessage[]>();
let nativeFallbackActive = false;
let wasConnected = false;
let hasConnectionFailure = false;

interface ChatConnectionOptions {
  chatroomId: number;
  channelId: number;
  initialMessageIds: string[];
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

function publishEvent(event: RealtimeEvent, channel?: string): void {
  eventListeners.forEach((listener) => listener(event, channel));
}

function publishNativeSnapshots(): void {
  nativeMessageSnapshots.forEach((entries, channel) => {
    entries.forEach(({ message }) => {
      publishEvent({ name: 'App\\Events\\ChatMessageEvent', data: message }, channel);
    });
  });
}

function isChatMessageEvent(event: RealtimeEvent): boolean {
  return event.name.replace(/^\./u, '').split('\\').at(-1) === 'ChatMessageEvent';
}

function getChatMessageRecord(value: unknown): Record<string, unknown> | null {
  const record = getRecord(value);
  return getRecord(record?.data) ?? record;
}

function getChatMessageId(value: unknown): string {
  const id = getChatMessageRecord(value)?.id;
  return typeof id === 'string' || typeof id === 'number' ? String(id) : '';
}

export function publishNativeChatMessages(messages: unknown[]): void {
  const entriesByChannel = new Map<string, ConfirmedReactChatMessage[]>();
  messages.forEach((message) => {
    const entry = getConfirmedReactChatMessage(message);
    if (!entry) return;
    const entries = entriesByChannel.get(entry.channel) ?? [];
    entries.push(entry);
    entriesByChannel.set(entry.channel, entries);
  });

  entriesByChannel.forEach((entries, channel) => {
    const previousEntries = nativeMessageSnapshots.get(channel);
    const previousIds = previousEntries ? new Set(previousEntries.map(({ id }) => id)) : null;
    const continuesSnapshot = previousIds ? entries.some(({ id }) => previousIds.has(id)) : false;
    const currentEntries = entries.slice(-maximumNativeSnapshotMessages);
    nativeMessageSnapshots.set(channel, currentEntries);
    if (!previousIds || !continuesSnapshot) return;

    currentEntries.forEach(({ id, message }) => {
      if (!previousIds.has(id) && nativeFallbackActive) {
        publishEvent({ name: 'App\\Events\\ChatMessageEvent', data: message }, channel);
      }
    });
  });
}

function getConnectionStatus(): ChatConnectionStatus {
  if (connectedSockets.size) return 'connected';
  return wasConnected || hasConnectionFailure ? 'reconnecting' : 'connecting';
}

function publishConnectionStatus(): void {
  const status = getConnectionStatus();
  connectionListeners.forEach((listener) => listener(status));
}

function markSocketUnavailable(socket: WebSocket): void {
  const wasActive = connectedSockets.delete(socket);
  const fallbackChanged = !nativeFallbackActive && connectedSockets.size === 0;
  nativeFallbackActive = connectedSockets.size === 0;
  hasConnectionFailure = true;
  if (wasActive || fallbackChanged) {
    publishConnectionStatus();
    if (fallbackChanged) publishNativeSnapshots();
  }
}

function markBrowserOffline(): void {
  const fallbackChanged = !nativeFallbackActive && connectedSockets.size === 0;
  nativeFallbackActive = connectedSockets.size === 0;
  hasConnectionFailure = true;
  if (fallbackChanged) {
    publishConnectionStatus();
    publishNativeSnapshots();
  }
}

function markSocketActive(socket: WebSocket): void {
  const alreadyActive = connectedSockets.has(socket);
  connectedSockets.add(socket);
  nativeFallbackActive = false;
  wasConnected = true;
  hasConnectionFailure = false;
  if (!alreadyActive) publishConnectionStatus();
}

function send(socket: WebSocket, payload: unknown): void {
  if (socket.readyState === 1) socket.send(JSON.stringify(payload));
}

function subscribeToChannels(socket: WebSocket, channels: Set<string>): void {
  channels.forEach((channel) => send(socket, { event: 'pusher:subscribe', data: { auth: '', channel } }));
}

function connectPusher(channels: Set<string>, chatChannel: string): () => void {
  let socket: WebSocket | null = null;
  let reconnectTimer: number | null = null;
  let reconnectAttempts = 0;
  let stopped = false;

  nativeFallbackActive = false;
  hasConnectionFailure = false;

  const clearReconnectTimer = (): void => {
    if (reconnectTimer === null) return;
    window.clearTimeout(reconnectTimer);
    reconnectTimer = null;
  };

  const scheduleReconnect = (): void => {
    if (stopped || reconnectTimer !== null || !window.navigator.onLine) return;
    reconnectAttempts += 1;
    const delay = Math.min(1_000 * 2 ** (reconnectAttempts - 1), maximumReconnectDelay);
    reconnectTimer = window.setTimeout((): void => {
      reconnectTimer = null;
      connect();
    }, delay);
  };

  function connect(): void {
    if (stopped || !window.navigator.onLine) return;
    const nextSocket = new window.WebSocket(pusherUrl);
    socket = nextSocket;

    const failConnection = (): void => {
      if (stopped || socket !== nextSocket) return;
      markSocketUnavailable(nextSocket);
      if (nextSocket.readyState === 0 || nextSocket.readyState === 1) nextSocket.close();
    };

    nextSocket.addEventListener('open', (): void => {
      if (stopped || socket !== nextSocket) return;
      log.debug('Chat event socket opened (site/kick)');
    });
    nextSocket.addEventListener('message', (message): void => {
      if (stopped || socket !== nextSocket || typeof message.data !== 'string') return;
      const envelope = getRecord(parseJson(message.data));
      const eventName = envelope?.event;
      if (eventName === 'pusher:connection_established') {
        subscribeToChannels(nextSocket, channels);
        return;
      }
      if (eventName === 'pusher_internal:subscription_succeeded') {
        if (envelope?.channel === chatChannel) {
          reconnectAttempts = 0;
          markSocketActive(nextSocket);
          log.debug('Chat event socket subscribed (site/kick)');
        }
        return;
      }
      if (eventName === 'pusher:ping') {
        send(nextSocket, { event: 'pusher:pong', data: '{}' });
        return;
      }
      if (
        eventName === 'pusher:error' ||
        (eventName === 'pusher:subscription_error' && envelope?.channel === chatChannel)
      ) {
        failConnection();
        return;
      }
      if (typeof eventName === 'string' && eventName.startsWith('pusher_internal:')) return;
      parseRealtimeEvents(message.data).forEach(({ event, channel }) => publishEvent(event, channel));
    });
    nextSocket.addEventListener('close', (): void => {
      if (stopped || socket !== nextSocket) {
        connectedSockets.delete(nextSocket);
        return;
      }
      markSocketUnavailable(nextSocket);
      if (socket === nextSocket) scheduleReconnect();
    });
    nextSocket.addEventListener('error', failConnection);
  }

  const handleOffline = (): void => {
    clearReconnectTimer();
    const currentSocket = socket;
    if (!currentSocket) {
      markBrowserOffline();
      return;
    }
    markSocketUnavailable(currentSocket);
    if (currentSocket.readyState === 0 || currentSocket.readyState === 1) currentSocket.close();
  };

  const handleOnline = (): void => {
    const currentSocket = socket;
    if (currentSocket && (currentSocket.readyState === 0 || currentSocket.readyState === 1)) return;
    clearReconnectTimer();
    reconnectAttempts = 0;
    connect();
  };

  window.addEventListener('offline', handleOffline);
  window.addEventListener('online', handleOnline);
  if (window.navigator.onLine) connect();
  else markBrowserOffline();

  return (): void => {
    stopped = true;
    clearReconnectTimer();
    window.removeEventListener('offline', handleOffline);
    window.removeEventListener('online', handleOnline);
    if (!socket) return;
    connectedSockets.delete(socket);
    if (socket.readyState === 0 || socket.readyState === 1) socket.close();
    socket = null;
  };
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
  initialMessageIds,
  onEvent,
  onConnectionChange,
  onRecovery,
}: ChatConnectionOptions): () => void {
  const channels = getChatChannels(chatroomId, channelId);
  const chatChannel = `chatrooms.${chatroomId}.v2`;
  const messageArbiter = createChatMessageArbiter(2_000, initialMessageIds);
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
    if (isChatMessageEvent(event)) {
      if (channel !== chatChannel) return;
      const messageId = getChatMessageId(event.data);
      if (!messageArbiter.accept(messageId)) return;
    }
    if (!channel || channels.has(channel)) onEvent(event);
  };

  eventListeners.add(handleEvent);
  connectionListeners.add(handleConnectionChange);
  handleConnectionChange(getConnectionStatus());
  const disconnectSocket = connectPusher(channels, chatChannel);

  return (): void => {
    stopped = true;
    clearRecoveryTimer();
    eventListeners.delete(handleEvent);
    connectionListeners.delete(handleConnectionChange);
    disconnectSocket();
    nativeMessageSnapshots.delete(chatChannel);
    if (!connectionListeners.size) {
      connectedSockets.clear();
      nativeFallbackActive = false;
      wasConnected = false;
      hasConnectionFailure = false;
    }
  };
}
