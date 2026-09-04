import { log } from '~/common/logger';
import type { ChatConnectionStatus } from '~/types/chat';
import type { RealtimeEvent } from '~/types/events';
import type { RealtimeBridgeMessage, RealtimeStateRequestMessage } from '~/types/realtime';

const connectionTimeout = 5_000;
const recoveryInterval = 10_000;
const eventListeners = new Set<(event: RealtimeEvent, channel?: string) => void>();
const connectionListeners = new Set<(status: ChatConnectionStatus) => void>();
let bridgeInitialized = false;
let bridgeConnected = false;
let bridgeWasConnected = false;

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

function getChatChannels(chatroomId: number, channelId: number): Set<string> {
  return new Set([
    `chatrooms.${chatroomId}`,
    `chatrooms.${chatroomId}.v2`,
    `chatroom_${chatroomId}`,
    `channel_${channelId}`,
    `channel.${channelId}`,
  ]);
}

function isBridgeMessage(value: unknown): value is RealtimeBridgeMessage {
  const message = getRecord(value);
  if (message?.source !== 'zenx-realtime' || message.sender !== 'bridge') return false;
  if (message.type === 'state') return typeof message.connected === 'boolean';
  return message.type === 'event' && typeof message.data === 'string';
}

function getConnectionStatus(): ChatConnectionStatus {
  if (bridgeConnected) return 'connected';
  return bridgeWasConnected ? 'reconnecting' : 'connecting';
}

function publishConnectionStatus(): void {
  const status = getConnectionStatus();
  connectionListeners.forEach((listener) => listener(status));
}

function setBridgeConnection(connected: boolean): void {
  const changed = bridgeConnected !== connected;
  bridgeConnected = connected;
  if (connected) bridgeWasConnected = true;
  if (!changed) return;

  publishConnectionStatus();
  if (connected) log.debug('Kick realtime bridge connected (site/kick)');
}

function handleBridgeMessage(event: MessageEvent<unknown>): void {
  if (event.source !== window || event.origin !== window.location.origin || !isBridgeMessage(event.data)) return;
  if (event.data.type === 'state') {
    setBridgeConnection(event.data.connected);
    return;
  }

  setBridgeConnection(true);
  for (const publication of parseRealtimeEvents(event.data.data)) {
    eventListeners.forEach((listener) => listener(publication.event, publication.channel));
  }
}

function requestBridgeState(): void {
  const message: RealtimeStateRequestMessage = {
    source: 'zenx-realtime',
    sender: 'client',
    type: 'state-request',
  };
  window.postMessage(message, window.location.origin);
}

function initializeRealtimeBridge(): void {
  if (bridgeInitialized) return;
  bridgeInitialized = true;
  window.addEventListener('message', handleBridgeMessage);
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
    if (stopped || bridgeConnected || recoveryTimer !== null) return;
    recoveryTimer = window.setTimeout((): void => {
      recoveryTimer = null;
      recoveryActive = true;
      onConnectionChange('reconnecting');
      onRecovery();
      requestBridgeState();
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

  initializeRealtimeBridge();
  eventListeners.add(handleEvent);
  connectionListeners.add(handleConnectionChange);
  handleConnectionChange(getConnectionStatus());
  requestBridgeState();

  return (): void => {
    stopped = true;
    clearRecoveryTimer();
    eventListeners.delete(handleEvent);
    connectionListeners.delete(handleConnectionChange);
  };
}
