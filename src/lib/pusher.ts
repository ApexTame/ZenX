import type { PusherEnvelope, PusherEvent } from '~/types/events';
import type { ChatConnectionStatus } from '~/types/chat';
import { log } from '~/common/logger';

const socketUrl = 'wss://ws-us2.pusher.com/app/32cbd69e4b950bf97679?protocol=7&client=js&version=8.4.0&flash=false';
const maximumReconnectDelay = 30_000;
const nativeListeners = new Set<(event: PusherEvent, channel?: string) => void>();
const zenxSockets = new WeakSet<WebSocket>();
let nativeWebSocket: typeof WebSocket | null = null;

interface ChatConnectionOptions {
  chatroomId: number;
  channelId: number;
  onEvent: (event: PusherEvent) => void;
  onConnectionChange: (status: ChatConnectionStatus) => void;
}

export function parsePusherEnvelope(raw: string): PusherEnvelope | null {
  try {
    const value = JSON.parse(raw) as unknown;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;

    const envelope = value as Record<string, unknown>;
    if (typeof envelope.event !== 'string') return null;

    return {
      event: envelope.event,
      ...(typeof envelope.channel === 'string' ? { channel: envelope.channel } : {}),
      data: envelope.data,
    };
  } catch {
    return null;
  }
}

export function parsePusherData(value: unknown): unknown {
  if (typeof value !== 'string') return value;

  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

function send(socket: WebSocket, event: string, data: unknown): void {
  if (socket.readyState !== WebSocket.OPEN) return;
  socket.send(JSON.stringify({ event, data }));
}

function getChatChannels(chatroomId: number, channelId: number): string[] {
  return [
    `chatrooms.${chatroomId}`,
    `chatrooms.${chatroomId}.v2`,
    `chatroom_${chatroomId}`,
    `channel_${channelId}`,
    `channel.${channelId}`,
  ];
}

function subscribe(socket: WebSocket, channels: string[]): void {
  for (const channel of channels) {
    send(socket, 'pusher:subscribe', { auth: '', channel });
  }
}

function getPusherEvent(raw: string): { event: PusherEvent; channel?: string } | null {
  const envelope = parsePusherEnvelope(raw);
  if (!envelope || envelope.event.startsWith('pusher:') || envelope.event.startsWith('pusher_internal:')) return null;

  return {
    event: { name: envelope.event, data: parsePusherData(envelope.data) },
    ...(envelope.channel ? { channel: envelope.channel } : {}),
  };
}

export function interceptNativePusherEvents(): void {
  if (nativeWebSocket) return;

  nativeWebSocket = window.WebSocket;
  window.WebSocket = new Proxy(nativeWebSocket, {
    construct(target, argumentsList, newTarget) {
      const socket = Reflect.construct(target, argumentsList, newTarget) as WebSocket;
      socket.addEventListener('message', (message: MessageEvent<unknown>) => {
        if (zenxSockets.has(socket) || typeof message.data !== 'string') return;
        const parsed = getPusherEvent(message.data);
        if (parsed) nativeListeners.forEach((listener) => listener(parsed.event, parsed.channel));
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
  const channelSet = new Set(channels);
  let socket: WebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectAttempts = 0;
  let stopped = false;

  const handleNativeEvent = (event: PusherEvent, channel?: string): void => {
    if (!channel || channelSet.has(channel)) onEvent(event);
  };
  nativeListeners.add(handleNativeEvent);

  const scheduleReconnect = (): void => {
    if (stopped) return;
    onConnectionChange('reconnecting');
    reconnectAttempts += 1;
    const delay = Math.min(1_000 * 2 ** (reconnectAttempts - 1), maximumReconnectDelay);
    log.warn(`Chat events reconnecting in ${delay}ms (site/kick)`);
    reconnectTimer = setTimeout(connect, delay);
  };

  const connect = (): void => {
    if (stopped) return;

    onConnectionChange(reconnectAttempts ? 'reconnecting' : 'connecting');
    let connection: WebSocket;
    try {
      connection = new WebSocket(socketUrl);
    } catch {
      scheduleReconnect();
      return;
    }
    socket = connection;
    zenxSockets.add(connection);
    connection.addEventListener('open', () => {
      if (stopped) {
        connection.close();
        return;
      }
      reconnectAttempts = 0;
      onConnectionChange('connected');
      subscribe(connection, channels);
      log.debug('Chat event socket connected (site/kick)');
    });
    connection.addEventListener('message', (message: MessageEvent<unknown>) => {
      if (typeof message.data !== 'string') return;

      const envelope = parsePusherEnvelope(message.data);
      if (!envelope) return;

      if (envelope.event === 'pusher:ping') {
        send(connection, 'pusher:pong', '{}');
        return;
      }

      const parsed = getPusherEvent(message.data);
      if (parsed) onEvent(parsed.event);
    });
    connection.addEventListener('error', () => connection.close());
    connection.addEventListener('close', () => {
      if (socket === connection) socket = null;
      if (stopped) return;
      scheduleReconnect();
    });
  };

  connect();

  return (): void => {
    stopped = true;
    nativeListeners.delete(handleNativeEvent);
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = null;
    socket?.close();
    socket = null;
  };
}
