import { asRecord } from '~/common/objects';
import { log } from '~/lib/logger';
import type { RealtimeEvent } from '~/types/events';

const socketUrl = 'wss://ws-us2.pusher.com/app/32cbd69e4b950bf97679?protocol=7&client=js&version=8.4.0-rc2&flash=false';
const connectionTimeout = 10_000;
const activityTimeout = 120_000;
const pongTimeout = 30_000;
const maximumReconnectDelay = 30_000;

interface PusherOptions {
  onEvent: (channel: string, event: RealtimeEvent) => void;
  onSubscribed: (channel: string) => void;
  onDisconnect: () => void;
}

export interface PusherConnection {
  subscribe: (channel: string) => void;
  unsubscribe: (channel: string) => void;
  stop: () => void;
}

function parseData(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

/** Owns the socket, protocol deadlines and channel subscriptions for this page. */
export function createPusherConnection({ onEvent, onSubscribed, onDisconnect }: PusherOptions): PusherConnection {
  const channels = new Map<string, number>();
  const subscribed = new Set<string>();
  let socket: WebSocket | null = null;
  let socketController: AbortController | null = null;
  let handshakeTimer = 0;
  let heartbeatTimer = 0;
  let reconnectTimer = 0;
  let reconnectAttempts = 0;
  let lastActivity = 0;
  let idleTimeout = activityTimeout;
  let awaitingPong = false;
  let established = false;
  let stopped = false;
  let rejected = false;

  const clearSocket = (): void => {
    window.clearTimeout(handshakeTimer);
    window.clearTimeout(heartbeatTimer);
    channels.forEach((timer) => window.clearTimeout(timer));
    channels.forEach((_, channel) => channels.set(channel, 0));
    handshakeTimer = 0;
    heartbeatTimer = 0;
    awaitingPong = false;
    established = false;
    subscribed.clear();
    socketController?.abort();
    socketController = null;
    const previous = socket;
    socket = null;
    if (previous && previous.readyState < 2) previous.close();
  };

  const reconnect = (reason: string, code = 0): void => {
    if (stopped) return;
    clearSocket();
    onDisconnect();
    if (code >= 4000 && code < 4100) {
      rejected = true;
      log.warn('Chat connection rejected by Pusher (site/kick)', { code, reason });
      return;
    }
    if (reconnectTimer || !channels.size || !window.navigator.onLine) return;
    const backoff = Math.min(1_000 * 2 ** Math.min(reconnectAttempts++, 5), maximumReconnectDelay);
    const delay =
      code >= 4200 && code < 4300
        ? 0
        : Math.min(maximumReconnectDelay, Math.round(backoff * (1 + Math.random() * 0.2)));
    log.debug('Chat connection reconnecting (site/kick)', { reason, delay });
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = 0;
      connect();
    }, delay);
  };

  const send = (event: string, data: unknown): boolean => {
    if (socket?.readyState !== 1) return false;
    try {
      socket.send(JSON.stringify({ event, data }));
      return true;
    } catch {
      reconnect('Could not send to the chat socket');
      return false;
    }
  };

  const probe = (): void => {
    if (!established || awaitingPong) return;
    window.clearTimeout(heartbeatTimer);
    if (!send('pusher:ping', {})) return;
    awaitingPong = true;
    heartbeatTimer = window.setTimeout(() => reconnect('Heartbeat timed out'), pongTimeout);
  };

  const checkActivity = (): void => {
    const remaining = idleTimeout - (Date.now() - lastActivity);
    if (remaining > 0) heartbeatTimer = window.setTimeout(checkActivity, remaining);
    else probe();
  };

  const subscribe = (channel: string): void => {
    if (!established || subscribed.has(channel) || channels.get(channel)) return;
    if (!send('pusher:subscribe', { auth: '', channel })) return;
    channels.set(
      channel,
      window.setTimeout(() => reconnect(`Subscription timed out: ${channel}`), connectionTimeout),
    );
  };

  const handleMessage = (message: MessageEvent): void => {
    if (typeof message.data !== 'string') return;
    const envelope = asRecord(parseData(message.data));
    if (typeof envelope?.event !== 'string') return;
    lastActivity = Date.now();
    if (awaitingPong) {
      awaitingPong = false;
      window.clearTimeout(heartbeatTimer);
      heartbeatTimer = window.setTimeout(checkActivity, idleTimeout);
    }
    const { event, channel } = envelope;
    if (event === 'pusher:connection_established') {
      if (established) return;
      const data = asRecord(parseData(envelope.data));
      if (typeof data?.socket_id !== 'string') {
        reconnect('Invalid Pusher handshake');
        return;
      }
      established = true;
      window.clearTimeout(handshakeTimer);
      const serverTimeout = data.activity_timeout;
      idleTimeout =
        typeof serverTimeout === 'number' && Number.isFinite(serverTimeout) && serverTimeout > 0
          ? Math.min(activityTimeout, serverTimeout * 1_000)
          : activityTimeout;
      heartbeatTimer = window.setTimeout(checkActivity, idleTimeout);
      channels.forEach((_, name) => subscribe(name));
      return;
    }
    if (event === 'pusher:ping') {
      send('pusher:pong', {});
      return;
    }
    if (event === 'pusher:error') {
      const data = asRecord(parseData(envelope.data));
      const code = typeof data?.code === 'number' ? data.code : 0;
      if (code >= 4300 && code < 4400) {
        log.warn('Pusher rejected a chat request (site/kick)', { code });
        return;
      }
      reconnect('Pusher protocol error', code);
      return;
    }
    if (typeof channel !== 'string' || !channels.has(channel)) return;
    if (event === 'pusher_internal:subscription_succeeded') {
      if (!established || subscribed.has(channel)) return;
      window.clearTimeout(channels.get(channel));
      channels.set(channel, 0);
      subscribed.add(channel);
      if (subscribed.size === channels.size) reconnectAttempts = 0;
      onSubscribed(channel);
      return;
    }
    if (event === 'pusher:subscription_error') {
      reconnect(`Subscription failed: ${channel}`);
      return;
    }
    if (subscribed.has(channel) && !event.startsWith('pusher:') && !event.startsWith('pusher_internal:'))
      onEvent(channel, { name: event, data: parseData(envelope.data) });
  };

  function connect(): void {
    if (stopped || rejected || socket || !channels.size || !window.navigator.onLine) return;
    try {
      const next = new window.WebSocket(socketUrl);
      socket = next;
      socketController = new AbortController();
      const { signal } = socketController;
      next.addEventListener('message', handleMessage, { signal });
      next.addEventListener('error', () => reconnect('Socket error'), { signal });
      next.addEventListener('close', (event) => reconnect('Socket closed', event.code), { signal });
      handshakeTimer = window.setTimeout(() => reconnect('Handshake timed out'), connectionTimeout);
    } catch {
      reconnect('Could not open the chat socket');
    }
  }

  const handleOffline = (): void => {
    window.clearTimeout(reconnectTimer);
    reconnectTimer = 0;
    clearSocket();
    onDisconnect();
  };
  const handleOnline = (): void => {
    if (socket) {
      probe();
      return;
    }
    window.clearTimeout(reconnectTimer);
    reconnectTimer = 0;
    reconnectAttempts = 0;
    connect();
  };
  const handleVisible = (): void => {
    if (document.visibilityState === 'visible') handleOnline();
  };
  window.addEventListener('offline', handleOffline);
  window.addEventListener('online', handleOnline);
  window.addEventListener('pageshow', handleOnline);
  document.addEventListener('visibilitychange', handleVisible);

  return {
    subscribe: (channel) => {
      if (stopped || channels.has(channel)) return;
      channels.set(channel, 0);
      if (established) subscribe(channel);
      else if (!reconnectTimer) connect();
      if (!window.navigator.onLine || rejected) onDisconnect();
    },
    unsubscribe: (channel) => {
      if (!channels.has(channel)) return;
      const requested = Boolean(channels.get(channel)) || subscribed.has(channel);
      window.clearTimeout(channels.get(channel));
      channels.delete(channel);
      subscribed.delete(channel);
      if (established && requested) send('pusher:unsubscribe', { channel });
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      window.clearTimeout(reconnectTimer);
      clearSocket();
      channels.clear();
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('pageshow', handleOnline);
      document.removeEventListener('visibilitychange', handleVisible);
    },
  };
}
