import type { RealtimeBridgeMessage, RealtimeClientMessage } from '~/types/realtime';

const connectedSockets = new Set<WebSocket>();
const NativeWebSocket = window.WebSocket;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isStateRequest(value: unknown): value is RealtimeClientMessage {
  return (
    isRecord(value) && value.source === 'zenx-realtime' && value.sender === 'client' && value.type === 'state-request'
  );
}

function isKickRealtimeUrl(value: string): boolean {
  try {
    const url = new URL(value);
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

function postBridgeMessage(message: RealtimeBridgeMessage): void {
  window.postMessage(message, window.location.origin);
}

function postConnectionState(): void {
  postBridgeMessage({
    source: 'zenx-realtime',
    sender: 'bridge',
    type: 'state',
    connected: connectedSockets.size > 0,
  });
}

function trackSocket(socket: WebSocket): void {
  if (!isKickRealtimeUrl(socket.url)) return;

  socket.addEventListener('message', (event: MessageEvent<unknown>): void => {
    if (typeof event.data !== 'string') return;
    postBridgeMessage({ source: 'zenx-realtime', sender: 'bridge', type: 'event', data: event.data });
  });
  socket.addEventListener('open', (): void => {
    connectedSockets.add(socket);
    postConnectionState();
  });
  socket.addEventListener('close', (): void => {
    connectedSockets.delete(socket);
    postConnectionState();
  });
}

window.addEventListener('message', (event: MessageEvent<unknown>): void => {
  if (event.source !== window || event.origin !== window.location.origin || !isStateRequest(event.data)) return;
  postConnectionState();
});

window.WebSocket = new Proxy(NativeWebSocket, {
  construct(target, argumentsList, newTarget) {
    const socket = Reflect.construct(target, argumentsList, newTarget) as WebSocket;
    trackSocket(socket);
    return socket;
  },
});
