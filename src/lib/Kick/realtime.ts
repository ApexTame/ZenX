import { asRecord } from '~/common/objects';
import { createChatMessageArbiter, getConfirmedReactChatMessage } from '~/common/chat/messages';
import { createPusherConnection } from '~/lib/Kick/pusher';
import { log } from '~/lib/logger';
import type { ChatMessageArbiter, ConfirmedReactChatMessage } from '~/common/chat/messages';
import type { PusherConnection } from '~/lib/Kick/pusher';
import type { ChatConnectionStatus } from '~/types/chat';
import type { RealtimeEvent } from '~/types/events';

const recoveryDelay = 5_000;
const recoveryInterval = 10_000;
const maximumNativeSnapshotMessages = 2_000;
const rooms = new Map<string, ChatRoom>();
const channelRooms = new Map<string, Set<ChatRoom>>();
const nativeSnapshots = new Map<string, ConfirmedReactChatMessage[]>();
let connection: PusherConnection | null = null;

interface ChatConnectionOptions {
  chatroomId: number;
  channelId: number;
  initialMessageIds: string[];
  onEvent: (event: RealtimeEvent) => void;
  onConnectionChange: (status: ChatConnectionStatus) => void;
  onRecovery: () => void;
}

interface ChatSession extends Pick<ChatConnectionOptions, 'onEvent' | 'onConnectionChange' | 'onRecovery'> {
  messages: ChatMessageArbiter;
}

interface ChatRoom {
  channel: string;
  channels: string[];
  sessions: Set<ChatSession>;
  status: ChatConnectionStatus;
  recoveryTimer: number;
  needsRecovery: boolean;
}

function notify(room: ChatRoom, callback: (session: ChatSession) => void): void {
  room.sessions.forEach((session) => {
    try {
      callback(session);
    } catch (error) {
      log.error('Could not apply a chat connection update (site/kick)', error);
    }
  });
}

function deliver(room: ChatRoom, channel: string, event: RealtimeEvent): void {
  const isMessage = event.name.replace(/^\./u, '').split('\\').at(-1) === 'ChatMessageEvent';
  if (isMessage && channel !== room.channel) return;
  const payload = asRecord(event.data);
  const id = (asRecord(payload?.data) ?? payload)?.id;
  notify(room, (session) => {
    if (isMessage && !session.messages.accept(typeof id === 'string' || typeof id === 'number' ? String(id) : ''))
      return;
    session.onEvent(event);
  });
}

function deliverSnapshot(room: ChatRoom): void {
  nativeSnapshots.get(room.channel)?.forEach(({ message }) => {
    deliver(room, room.channel, { name: 'App\\Events\\ChatMessageEvent', data: message });
  });
}

function scheduleRecovery(room: ChatRoom, delay = recoveryDelay): void {
  if (room.recoveryTimer || room.status === 'connected' || !room.sessions.size) return;
  room.recoveryTimer = window.setTimeout(() => {
    room.recoveryTimer = 0;
    room.needsRecovery = true;
    if (window.navigator.onLine) notify(room, (session) => session.onRecovery());
    scheduleRecovery(room, recoveryInterval);
  }, delay);
}

function setStatus(room: ChatRoom, status: ChatConnectionStatus): void {
  if (room.status === status) return;
  room.status = status;
  notify(room, (session) => session.onConnectionChange(status));
  if (status === 'connected') {
    window.clearTimeout(room.recoveryTimer);
    room.recoveryTimer = 0;
    const recover = room.needsRecovery;
    room.needsRecovery = false;
    if (recover) notify(room, (session) => session.onRecovery());
  } else {
    room.needsRecovery = true;
    deliverSnapshot(room);
    scheduleRecovery(room);
  }
}

function getConnection(): PusherConnection {
  connection ??= createPusherConnection({
    onEvent: (channel, event) => channelRooms.get(channel)?.forEach((room) => deliver(room, channel, event)),
    onSubscribed: (channel) => {
      const room = rooms.get(channel);
      if (room) setStatus(room, 'connected');
    },
    onDisconnect: () => rooms.forEach((room) => setStatus(room, 'reconnecting')),
  });
  return connection;
}

/** Confirmed native messages keep each affected chat moving while its subscription recovers. */
export function publishNativeChatMessages(messages: unknown[]): void {
  const snapshots = new Map<string, ConfirmedReactChatMessage[]>();
  messages.forEach((message) => {
    const entry = getConfirmedReactChatMessage(message);
    if (!entry) return;
    const entries = snapshots.get(entry.channel) ?? [];
    entries.push(entry);
    snapshots.set(entry.channel, entries);
  });
  snapshots.forEach((entries, channel) => {
    const previous = nativeSnapshots.get(channel);
    const previousIds = previous ? new Set(previous.map(({ id }) => id)) : null;
    const continuesSnapshot = previousIds && entries.some(({ id }) => previousIds.has(id));
    const current = entries.slice(-maximumNativeSnapshotMessages);
    nativeSnapshots.set(channel, current);
    if (nativeSnapshots.size > 20) {
      const oldest = nativeSnapshots.keys().next().value;
      if (oldest) nativeSnapshots.delete(oldest);
    }
    const room = rooms.get(channel);
    if (!room || room.status === 'connected' || !continuesSnapshot) return;
    current.forEach(({ id, message }) => {
      if (!previousIds.has(id)) deliver(room, channel, { name: 'App\\Events\\ChatMessageEvent', data: message });
    });
  });
}

/** Sessions share transport, but own their connection status, recovery and message deduplication. */
export function connectChatEvents(options: ChatConnectionOptions): () => void {
  const { chatroomId, channelId, initialMessageIds } = options;
  const channel = `chatrooms.${chatroomId}.v2`;
  let room = rooms.get(channel);
  const newRoom = !room;
  if (!room) {
    room = {
      channel,
      channels: [
        `chatrooms.${chatroomId}`,
        channel,
        `chatroom_${chatroomId}`,
        `channel_${channelId}`,
        `channel.${channelId}`,
      ],
      sessions: new Set(),
      status: 'connecting',
      recoveryTimer: 0,
      needsRecovery: false,
    };
    rooms.set(channel, room);
  }
  const session: ChatSession = {
    onEvent: options.onEvent,
    onConnectionChange: options.onConnectionChange,
    onRecovery: options.onRecovery,
    messages: createChatMessageArbiter(2_000, initialMessageIds),
  };
  room.sessions.add(session);
  options.onConnectionChange(room.status);
  if (newRoom) {
    const socket = getConnection();
    room.channels.forEach((name) => {
      const subscribers = channelRooms.get(name) ?? new Set<ChatRoom>();
      subscribers.add(room);
      channelRooms.set(name, subscribers);
      socket.subscribe(name);
    });
    scheduleRecovery(room);
  }
  return (): void => {
    if (!room.sessions.delete(session) || room.sessions.size) return;
    window.clearTimeout(room.recoveryTimer);
    room.recoveryTimer = 0;
    rooms.delete(channel);
    nativeSnapshots.delete(channel);
    room.channels.forEach((name) => {
      const subscribers = channelRooms.get(name);
      subscribers?.delete(room);
      if (subscribers?.size) return;
      channelRooms.delete(name);
      connection?.unsubscribe(name);
    });
    if (!rooms.size) {
      connection?.stop();
      connection = null;
      nativeSnapshots.clear();
    }
  };
}
