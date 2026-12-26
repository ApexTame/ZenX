import { asRecord } from '~/common/objects';
import { getDeletedMessageUpdate } from '~/common/chat/moderation';
import {
  getConfirmedReactChatMessage,
  getMessageRef,
  getWireEventName,
  parseLiveChatMessage,
} from '~/common/chat/messages';
import { createPusherConnection } from '~/lib/Kick/pusher';
import { log } from '~/lib/logger';
import type { PusherConnection } from '~/lib/Kick/pusher';
import type { ChatConnectionStatus, ChatMessage } from '~/types/chat';
import type { RealtimeEvent } from '~/types/events';

const maximumMessageIds = 2_000;
const maximumOptimisticIds = 500;
const rooms = new Map<string, ChatRoom>();
const channelRooms = new Map<string, Set<ChatRoom>>();
const nativeSnapshots = new Map<string, ChatMessage[]>();
const seenNativeIds = new Map<string, Set<string>>();
const ignoredOptimisticIds = new Set<string>();
let connection: PusherConnection | null = null;

interface ChatConnectionOptions {
  chatroomId: number;
  channelId: number;
  initialMessageIds: string[];
  onSnapshot?: (messages: ChatMessage[]) => void;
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
  deletedMessageIds: Set<string>;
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

function rememberMessageId(ids: Set<string>, id: string): void {
  ids.add(id);
  if (ids.size > maximumMessageIds) {
    const oldest = ids.values().next().value;
    if (oldest) ids.delete(oldest);
  }
}

function applyRoomDeletion(room: ChatRoom, message: ChatMessage): ChatMessage {
  return room.deletedMessageIds.has(message.id) ? { ...message, moderationState: 'deleted' } : message;
}

function deliver(room: ChatRoom, channel: string, event: RealtimeEvent): void {
  const name = getWireEventName(event.name);
  const isMessage = name === 'ChatMessageEvent';
  if (isMessage && channel !== room.channel) return;
  if (name === 'MessageDeletedEvent') {
    // Independent automation sessions must also see deletions that arrive before the message.
    const deletion = getDeletedMessageUpdate(event.data);
    if (deletion) rememberMessageId(room.deletedMessageIds, deletion.messageId);
  } else if (name === 'ChatroomClearEvent') {
    // Keep seen IDs so the next native array cannot repopulate the cleared snapshot.
    nativeSnapshots.delete(room.channel);
  }
  // Validate before remembering an ID: incomplete native/HTTP payloads cannot suppress Pusher.
  const parsed = isMessage ? (event.message ?? parseLiveChatMessage(event.name, event.data)) : null;
  const message = parsed && applyRoomDeletion(room, parsed);
  if (isMessage && !message) {
    const envelope = asRecord(event.data);
    const payload = asRecord(envelope?.data) ?? envelope;
    if (payload?.type !== 'celebration') return;
  }
  const messageRef = message ? getMessageRef(event.data) : null;
  const optimisticId = message && messageRef && messageRef !== message.id ? messageRef : null;
  if (optimisticId) ignoreOptimisticChatMessageId(optimisticId);
  notify(room, (session) => {
    let replacesMessageId: string | undefined;
    if (message) {
      if (session.messageIds.has(message.id)) return;
      if (optimisticId && session.messageIds.has(optimisticId)) replacesMessageId = optimisticId;
      rememberMessageId(session.messageIds, message.id);
    }
    session.onEvent(message ? { ...event, message, ...(replacesMessageId ? { replacesMessageId } : {}) } : event);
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

function rememberSeenNativeId(channel: string, id: string): Set<string> {
  let ids = seenNativeIds.get(channel);
  if (!ids) {
    ids = new Set();
    seenNativeIds.set(channel, ids);
    if (seenNativeIds.size > 20) seenNativeIds.delete(seenNativeIds.keys().next().value!);
  }
  ids.add(id);
  if (ids.size > maximumMessageIds) {
    const oldest = ids.values().next().value;
    if (oldest) ids.delete(oldest);
  }
  return ids;
}

function getRawNativeMessageMeta(value: unknown): { channel: string; id: string } | null {
  const entry = asRecord(value);
  if (entry?.type !== 'message') return null;
  const message = asRecord(entry.data);
  const id = message?.id;
  if (typeof id !== 'string') return null;
  const chatroomId = Number(message?.chatroom_id ?? message?.chat_id);
  if (!Number.isSafeInteger(chatroomId) || chatroomId <= 0) return null;
  return { channel: `chatrooms.${String(chatroomId)}.v2`, id };
}

function allSessionsHaveMessage(room: ChatRoom, id: string): boolean {
  for (const session of room.sessions) {
    if (!session.messageIds.has(id)) return false;
  }
  return room.sessions.size > 0;
}

/** Kick now inserts optimistic native entries using the client UUID message_ref before server confirmation. */
export function ignoreOptimisticChatMessageId(id: string): void {
  if (!id) return;
  ignoredOptimisticIds.add(id);
  if (ignoredOptimisticIds.size > maximumOptimisticIds) {
    const oldest = ignoredOptimisticIds.values().next().value;
    if (oldest) ignoredOptimisticIds.delete(oldest);
  }
  for (const [channel, snapshot] of nativeSnapshots) {
    const next = snapshot.filter((entry) => entry.id !== id);
    if (next.length !== snapshot.length) nativeSnapshots.set(channel, next);
  }
}

/** Confirmed native delivery is useful even while the independent ZenX socket is healthy. */
export function publishNativeChatMessages(messages: unknown[]): void {
  const touchedChannels = new Set<string>();

  for (const message of messages) {
    const meta = getRawNativeMessageMeta(message);
    if (!meta || ignoredOptimisticIds.has(meta.id)) continue;
    // Skip already-processed native entries in O(1) without re-parsing Kick's entire message array.
    if (seenNativeIds.get(meta.channel)?.has(meta.id)) {
      touchedChannels.add(meta.channel);
      continue;
    }

    const room = rooms.get(meta.channel);
    if (room && room.status === 'connected' && allSessionsHaveMessage(room, meta.id)) {
      rememberSeenNativeId(meta.channel, meta.id);
      touchedChannels.add(meta.channel);
      continue;
    }

    const entry = getConfirmedReactChatMessage(message);
    if (!entry) continue;
    touchedChannels.add(entry.channel);
    rememberSeenNativeId(entry.channel, entry.id);

    const snapshot = nativeSnapshots.get(entry.channel) ?? [];
    snapshot.push(entry.message);
    if (snapshot.length > maximumMessageIds) snapshot.splice(0, snapshot.length - maximumMessageIds);
    nativeSnapshots.set(entry.channel, snapshot);
    if (nativeSnapshots.size > 20) nativeSnapshots.delete(nativeSnapshots.keys().next().value!);

    if (room) {
      deliver(room, entry.channel, { name: 'App\\Events\\ChatMessageEvent', data: message, message: entry.message });
    }
  }

  for (const channel of touchedChannels) {
    const room = rooms.get(channel);
    if (!room || room.nativeAvailable || !navigator.onLine) continue;
    room.nativeAvailable = true;
    if (room.status !== 'connected') notify(room, (session) => session.onConnectionChange('fallback'));
  }
}

export function hasChatSession(chatroomId: number): boolean {
  return rooms.has('chatrooms.' + chatroomId + '.v2');
}

export function hasAnyChatSession(): boolean {
  return rooms.size > 0;
}

/** An accepted POST is a delivery source, not an optimistic message. */
export function publishSentChatMessage(chatroomId: number, value: unknown): void {
  const envelope = asRecord(value);
  if (asRecord(envelope?.status)?.error === true) return;
  const message = asRecord(envelope?.data);
  if (Number(message?.chatroom_id ?? message?.chat_id) !== chatroomId) return;
  const entry = getConfirmedReactChatMessage({ type: 'message', data: message });
  if (!entry) return;
  const room = rooms.get(entry.channel);
  if (room)
    deliver(room, entry.channel, { name: 'App\\Events\\ChatMessageEvent', data: message, message: entry.message });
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
      deletedMessageIds: new Set(),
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
  // Reconcile the history/subscription gap only for displays. Never run live automations on cached messages.
  if (options.onSnapshot) {
    const missing = nativeSnapshots.get(channel)?.filter((message) => !session.messageIds.has(message.id));
    if (missing?.length) {
      for (const [index, message] of missing.entries()) {
        rememberMessageId(session.messageIds, message.id);
        missing[index] = applyRoomDeletion(room, message);
      }
      options.onSnapshot(missing);
    }
  }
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
    seenNativeIds.delete(channel);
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
      seenNativeIds.clear();
      ignoredOptimisticIds.clear();
    }
  };
}
