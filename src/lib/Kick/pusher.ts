import { asRecord } from '~/common/objects';
import { log } from '~/lib/logger';
import { getPusherSocketUrl } from '~/lib/Kick/pusherConfig';
import type { RealtimeEvent } from '~/types/events';

const requestTimeout = 10_000;
const activityTimeout = 120_000;
const pongTimeout = 30_000;
const maximumRetryDelay = 30_000;

interface PusherOptions {
  onEvent: (channel: string, event: RealtimeEvent) => void;
  onSubscribed: (channel: string) => void;
  onSubscriptionLost: (channel: string) => void;
  onDisconnect: () => void;
}

export interface PusherConnection {
  subscribe: (channel: string) => void;
  unsubscribe: (channel: string) => void;
  stop: () => void;
}

interface Subscription {
  timer: number;
  pending: boolean;
  ready: boolean;
  attempts: number;
}

function parseData(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

function retryDelay(attempt: number, minimum = 250): number {
  return Math.min(maximumRetryDelay, minimum * 2 ** Math.min(attempt, 7) * (1 + Math.random() * 0.2));
}

/** One page socket; subscription failures recover independently of healthy channels. */
export function createPusherConnection(options: PusherOptions): PusherConnection {
  const channels = new Map<string, Subscription>();
  const lifecycle = new AbortController();
  const clientId = crypto.randomUUID();
  let socketUrl: string | null = null;
  let rejectedSocketUrl: string | null = null;
  let socket: WebSocket | null = null;
  let socketController: AbortController | null = null;
  let handshakeTimer = 0;
  let heartbeatTimer = 0;
  let retryTimer = 0;
  let stableTimer = 0;
  let attempts = 0;
  let established = false;
  let rejected = false;
  let idleTimeout = activityTimeout;
  let lastActivity = 0;
  let pingDeadline = 0;

  const clearSocket = (): void => {
    window.clearTimeout(handshakeTimer);
    window.clearTimeout(heartbeatTimer);
    window.clearTimeout(stableTimer);
    handshakeTimer = heartbeatTimer = stableTimer = 0;
    established = false;
    pingDeadline = 0;
    for (const subscription of channels.values()) {
      window.clearTimeout(subscription.timer);
      subscription.timer = 0;
      subscription.pending = subscription.ready = false;
    }
    socketController?.abort();
    socketController = null;
    const previous = socket;
    socket = null;
    if (previous && previous.readyState < previous.CLOSING) previous.close();
  };

  const reconnect = (reason: string, code = 0): void => {
    if (lifecycle.signal.aborted) return;
    clearSocket();
    options.onDisconnect();
    if (code >= 4000 && code < 4100) {
      log.warn('Chat connection rejected by Pusher (site/kick)', { code, reason });
      // A retired app key can be replaced by Kick's current connection descriptor.
      if (code === 4001 && socketUrl && rejectedSocketUrl !== socketUrl) {
        rejectedSocketUrl = socketUrl;
        void connect();
      } else rejected = true;
      return;
    }
    if (retryTimer || !channels.size || !navigator.onLine) return;
    const delay = code >= 4200 && code < 4300 ? 0 : retryDelay(attempts++, code >= 4100 ? 1_000 : 250);
    log.debug('Chat connection recovering (site/kick)', { reason, delay });
    retryTimer = window.setTimeout(() => {
      retryTimer = 0;
      connect();
    }, delay);
  };

  const send = (event: string, data: unknown): boolean => {
    if (!socket || socket.readyState !== socket.OPEN) return false;
    try {
      socket.send(JSON.stringify({ event, data }));
      return true;
    } catch {
      reconnect('Socket send failed');
      return false;
    }
  };

  const checkActivity = (): void => {
    heartbeatTimer = 0;
    if (!established) return;
    if (pingDeadline) {
      const remaining = pingDeadline - Date.now();
      if (remaining <= 0) reconnect('Heartbeat timed out');
      else heartbeatTimer = window.setTimeout(checkActivity, remaining);
      return;
    }
    const remaining = idleTimeout - (Date.now() - lastActivity);
    if (remaining > 0) heartbeatTimer = window.setTimeout(checkActivity, remaining);
    else probe();
  };

  function probe(): void {
    if (!established) return;
    window.clearTimeout(heartbeatTimer);
    if (pingDeadline) {
      checkActivity();
      return;
    }
    if (!send('pusher:ping', {})) return;
    pingDeadline = Date.now() + pongTimeout;
    heartbeatTimer = window.setTimeout(checkActivity, pongTimeout);
  }

  const retrySubscription = (channel: string, subscription: Subscription): void => {
    if (channels.get(channel) !== subscription || !established) return;
    window.clearTimeout(subscription.timer);
    subscription.pending = subscription.ready = false;
    options.onSubscriptionLost(channel);
    // A lost acknowledgement must not strand an already accepted subscription.
    if (!send('pusher:unsubscribe', { channel })) return;
    subscription.timer = window.setTimeout(
      () => {
        subscription.timer = 0;
        subscribe(channel, subscription);
      },
      retryDelay(subscription.attempts++, 1_000),
    );
  };

  const subscribe = (channel: string, subscription: Subscription): void => {
    if (!established || channels.get(channel) !== subscription || subscription.pending || subscription.ready) return;
    if (!send('pusher:subscribe', { auth: '', channel })) return;
    subscription.pending = true;
    subscription.timer = window.setTimeout(() => retrySubscription(channel, subscription), requestTimeout);
  };

  const receive = (message: MessageEvent): void => {
    if (typeof message.data !== 'string') return;
    const envelope = asRecord(parseData(message.data));
    if (typeof envelope?.event !== 'string') return;
    lastActivity = Date.now();
    if (pingDeadline) {
      pingDeadline = 0;
      window.clearTimeout(heartbeatTimer);
      heartbeatTimer = window.setTimeout(checkActivity, idleTimeout);
    }
    const { event, channel } = envelope;
    if (event === 'pusher:connection_established') {
      if (established) return;
      const data = asRecord(parseData(envelope.data));
      if (typeof data?.socket_id !== 'string' || !data.socket_id) {
        reconnect('Invalid handshake');
        return;
      }
      established = true;
      window.clearTimeout(handshakeTimer);
      handshakeTimer = 0;
      const timeout = data.activity_timeout;
      idleTimeout =
        typeof timeout === 'number' && Number.isFinite(timeout) && timeout > 0
          ? Math.min(activityTimeout, timeout * 1_000)
          : activityTimeout;
      heartbeatTimer = window.setTimeout(checkActivity, idleTimeout);
      stableTimer = window.setTimeout(() => {
        attempts = 0;
      }, 20_000);
      channels.forEach((subscription, name) => subscribe(name, subscription));
      return;
    }
    if (!established && event !== 'pusher:error') return;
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
      reconnect(typeof data?.message === 'string' ? data.message : 'Pusher protocol error', code);
      return;
    }
    if (typeof channel !== 'string') return;
    const subscription = channels.get(channel);
    if (!subscription) return;
    if (event === 'pusher_internal:subscription_succeeded') {
      if (!subscription.pending || subscription.ready) return;
      window.clearTimeout(subscription.timer);
      subscription.timer = subscription.attempts = 0;
      subscription.pending = false;
      subscription.ready = true;
      options.onSubscribed(channel);
      return;
    }
    if (event === 'pusher:subscription_error') {
      retrySubscription(channel, subscription);
      return;
    }
    if (subscription.ready && !event.startsWith('pusher:') && !event.startsWith('pusher_internal:'))
      options.onEvent(channel, { name: event, data: parseData(envelope.data) });
  };

  async function connect(): Promise<void> {
    if (lifecycle.signal.aborted || rejected || socketController || !channels.size || !navigator.onLine) return;
    const controller = new AbortController();
    socketController = controller;
    const currentAttempt = (): boolean => !lifecycle.signal.aborted && socketController === controller;
    handshakeTimer = window.setTimeout(() => {
      if (currentAttempt()) reconnect('Connection setup timed out');
    }, requestTimeout);
    try {
      const url = await getPusherSocketUrl(clientId, controller.signal);
      if (!currentAttempt()) return;
      if (url === rejectedSocketUrl) {
        rejected = true;
        clearSocket();
        return;
      }
      socketUrl = url;
      rejectedSocketUrl = null;
      const next = new window.WebSocket(socketUrl);
      socket = next;
      const { signal } = controller;
      const current = (): boolean => !lifecycle.signal.aborted && socket === next;
      next.addEventListener(
        'message',
        (event) => {
          if (current()) receive(event);
        },
        { signal },
      );
      next.addEventListener(
        'error',
        () => {
          if (current()) reconnect('Socket error');
        },
        { signal },
      );
      next.addEventListener(
        'close',
        (event) => {
          if (current()) reconnect(event.reason || 'Socket closed', event.code);
        },
        { signal },
      );
    } catch {
      if (currentAttempt()) reconnect('Could not open socket');
    }
  }

  const offline = (): void => {
    window.clearTimeout(retryTimer);
    retryTimer = 0;
    clearSocket();
    options.onDisconnect();
  };
  const resume = (): void => {
    if (!navigator.onLine) return;
    if (socket) {
      probe();
      return;
    }
    window.clearTimeout(retryTimer);
    retryTimer = 0;
    connect();
  };
  window.addEventListener('offline', offline, { signal: lifecycle.signal });
  window.addEventListener('online', resume, { signal: lifecycle.signal });
  window.addEventListener('pageshow', resume, { signal: lifecycle.signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.visibilityState === 'visible') resume();
    },
    { signal: lifecycle.signal },
  );

  return {
    subscribe: (channel) => {
      if (lifecycle.signal.aborted || channels.has(channel)) return;
      const subscription = { timer: 0, pending: false, ready: false, attempts: 0 };
      channels.set(channel, subscription);
      if (established) subscribe(channel, subscription);
      else if (!retryTimer) connect();
      if (!navigator.onLine || rejected) options.onDisconnect();
    },
    unsubscribe: (channel) => {
      const subscription = channels.get(channel);
      if (!subscription) return;
      channels.delete(channel);
      window.clearTimeout(subscription.timer);
      if (subscription.pending || subscription.ready) send('pusher:unsubscribe', { channel });
      if (!channels.size) {
        window.clearTimeout(retryTimer);
        retryTimer = 0;
        clearSocket();
      }
    },
    stop: () => {
      if (lifecycle.signal.aborted) return;
      lifecycle.abort();
      window.clearTimeout(retryTimer);
      clearSocket();
      channels.clear();
    },
  };
}
