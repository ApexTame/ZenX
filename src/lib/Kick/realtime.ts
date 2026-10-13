import { asRecord } from '~/common/objects';
import { getConfirmedReactChatMessage, parseLiveChatMessage } from '~/common/chat/messages';
import { createPusherConnection } from '~/lib/Kick/pusher';
import { log } from '~/lib/logger';
import type { ConfirmedReactChatMessage } from '~/common/chat/messages';
import type { PusherConnection } from '~/lib/Kick/pusher';
import type { ChatConnectionStatus } from '~/types/chat';
import type { RealtimeEvent } from '~/types/events';

const maximumMessageIds = 2_000;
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
  messageIds: Set<string>;
}

interface ChatRoom {
  channel: string;
  channels: string[];
  sessions: Set<ChatSession>;
  status: Exclude<ChatConnectionStatus, 'fallback'>;
  nativeAvailable: boolean;
  recoveryTimer: number;
  recoveryAttempts: number;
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
  const name = event.name.replace(/^\./u, '').split('\\').at(-1);
  const isMessage = name === 'ChatMessageEvent';
  if (isMessage && channel !== room.channel) return;
  // Validate before remembering an ID: incomplete native/HTTP payloads cannot suppress Pusher.
  const message = isMessage ? parseLiveChatMessage(event.name, event.data) : null;
  if (isMessage && !message) {
    const envelope = asRecord(event.data);
    const payload = asRecord(envelope?.data) ?? envelope;
    if (payload?.type !== 'celebration') return;
  }
  notify(room, (session) => {
    if (message) {
      if (session.messageIds.has(message.id)) return;
      session.messageIds.add(message.id);
      if (session.messageIds.size > maximumMessageIds) {
        const oldest = session.messageIds.values().next().value;
        if (oldest) session.messageIds.delete(oldest);
      }
    }
    session.onEvent(message ? { ...event, message } : event);
  });
}

function deliverSnapshot(room: ChatRoom): void {
  nativeSnapshots.get(room.channel)?.forEach(({ message }) => {
    deliver(room, room.channel, { name: 'App\\Events\\ChatMessageEvent', data: message });
  });
}

function scheduleRecovery(room: ChatRoom): void {
  if (room.recoveryTimer || room.status === 'connected' || !room.sessions.size) return;
  const delay = Math.min(30_000, 2_000 * 2 ** Math.min(room.recoveryAttempts++, 4));
  room.recoveryTimer = window.setTimeout(() => {
    room.recoveryTimer = 0;
    if (navigator.onLine) notify(room, (session) => session.onRecovery());
    scheduleRecovery(room);
  }, delay);
}

function getSessionStatus(room: ChatRoom): ChatConnectionStatus {
  return room.status !== 'connected' && room.nativeAvailable ? 'fallback' : room.status;
}

function setStatus(room: ChatRoom, status: ChatRoom['status']): void {
  const previous = getSessionStatus(room);
  const changed = room.status !== status;
  room.status = status;
  if (!navigator.onLine) room.nativeAvailable = false;
  const current = getSessionStatus(room);
  if (current !== previous) notify(room, (session) => session.onConnectionChange(current));
  if (!changed) return;
  if (status === 'connected') {
    window.clearTimeout(room.recoveryTimer);
    room.recoveryTimer = room.recoveryAttempts = 0;
    // Also close the gap between the initial history response and the first subscription.
    if (room.needsRecovery) {
      room.needsRecovery = false;
      notify(room, (session) => session.onRecovery());
    }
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
    onSubscriptionLost: (channel) => {
      const room = rooms.get(channel);
      if (room) setStatus(room, 'reconnecting');
    },
    onDisconnect: () => rooms.forEach((room) => setStatus(room, 'reconnecting')),
  });
  return connection;
}

/** Confirmed native delivery is useful even while the independent ZenX socket is healthy. */
export function publishNativeChatMessages(messages: unknown[]): void {
  const snapshots = new Map<string, ConfirmedReactChatMessage[]>();
  for (const message of messages) {
    const entry = getConfirmedReactChatMessage(message);
    if (!entry) continue;
    const entries = snapshots.get(entry.channel) ?? [];
    entries.push(entry);
    snapshots.set(entry.channel, entries);
  }
  snapshots.forEach((entries, channel) => {
    const previous = nativeSnapshots.get(channel);
    const previousIds = new Set(previous?.map(({ id }) => id));
    const current = entries.slice(-maximumMessageIds);
    nativeSnapshots.delete(channel);
    nativeSnapshots.set(channel, current);
    if (nativeSnapshots.size > 20) nativeSnapshots.delete(nativeSnapshots.keys().next().value!);
    const room = rooms.get(channel);
    if (!room) return;
    if (!room.nativeAvailable && navigator.onLine) {
      room.nativeAvailable = true;
      if (room.status !== 'connected') notify(room, (session) => session.onConnectionChange('fallback'));
    }
    for (const { id, message } of current) {
      if (!previousIds.has(id)) deliver(room, channel, { name: 'App\\Events\\ChatMessageEvent', data: message });
    }
  });
}

export function hasChatSession(chatroomId: number): boolean {
  return rooms.has('chatrooms.' + chatroomId + '.v2');
}

/** An accepted POST is a delivery source, not an optimistic message. */
export function publishSentChatMessage(chatroomId: number, value: unknown): void {
  const envelope = asRecord(value);
  if (asRecord(envelope?.status)?.error === true) return;
  const message = asRecord(envelope?.data);
  if (Number(message?.chatroom_id ?? message?.chat_id) !== chatroomId) return;
  if (!getConfirmedReactChatMessage({ type: 'message', data: message })) return;
  const channel = 'chatrooms.' + chatroomId + '.v2';
  const room = rooms.get(channel);
  if (room) deliver(room, channel, { name: 'App\\Events\\ChatMessageEvent', data: message });
}

/** Sessions share transport; IDs, recovery and callback lifetimes remain session-local. */
export function connectChatEvents(options: ChatConnectionOptions): () => void {
  const { chatroomId, channelId, initialMessageIds } = options;
  const channel = 'chatrooms.' + chatroomId + '.v2';
  let room = rooms.get(channel);
  const newRoom = !room;
  if (!room) {
    room = {
      channel,
      // Preserve Kick's moderation, gifts, rewards and channel events on their existing channels.
      channels: [
        channel,
        'chatrooms.' + chatroomId,
        'chatroom_' + chatroomId,
        'channel_' + channelId,
        'channel.' + channelId,
      ],
      sessions: new Set(),
      status: 'connecting',
      nativeAvailable: navigator.onLine && Boolean(nativeSnapshots.get(channel)?.length),
      recoveryTimer: 0,
      recoveryAttempts: 0,
      needsRecovery: true,
    };
    rooms.set(channel, room);
  }
  const session: ChatSession = {
    onEvent: options.onEvent,
    onConnectionChange: options.onConnectionChange,
    onRecovery: options.onRecovery,
    messageIds: new Set(initialMessageIds.slice(-maximumMessageIds)),
  };
  room.sessions.add(session);
  options.onConnectionChange(getSessionStatus(room));
  if (newRoom) {
    const socket = getConnection();
    room.channels.forEach((name) => {
      const subscribers = channelRooms.get(name) ?? new Set<ChatRoom>();
      subscribers.add(room);
      channelRooms.set(name, subscribers);
      socket.subscribe(name);
    });
    scheduleRecovery(room);
  } else if (room.status === 'connected') session.onRecovery();
  return (): void => {
    if (!room.sessions.delete(session) || room.sessions.size) return;
    window.clearTimeout(room.recoveryTimer);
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
