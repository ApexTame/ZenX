import type { ChatMessage, ChatReply, KickChatSender } from '~/types/chat';
import { asRecord } from '~/common/objects';
import { getMessageModerationDetails } from '~/common/chat/moderation';

export interface KickChatMessageResponse {
  id: string;
  chat_id: number;
  user_id: number;
  content: string;
  type: string;
  metadata: unknown;
  created_at: string;
  thread_parent_id: string | null;
  sender: KickChatSender | null;
}

function parseMetadata(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'string') return asRecord(value);

  try {
    return asRecord(JSON.parse(value));
  } catch {
    return null;
  }
}

function getString(value: unknown, key: string): string | null {
  const property = asRecord(value)?.[key];
  return typeof property === 'string' ? property : null;
}

function getReply(message: KickChatMessageResponse): ChatReply | null {
  if (message.thread_parent_id === message.id) return null;
  if (message.type !== 'reply' && !message.thread_parent_id) return null;

  const metadata = parseMetadata(message.metadata);
  const originalMessage = metadata?.original_message;
  const originalSender = metadata?.original_sender;
  const originalId = getString(originalMessage, 'id');
  const content = getString(originalMessage, 'content');

  if (!content || originalId === message.id) return null;

  return {
    username: getString(originalSender, 'username') ?? 'Unknown',
    content,
    ...(originalId ? { messageId: originalId } : {}),
    ...(message.thread_parent_id ? { threadId: message.thread_parent_id } : {}),
  };
}

function isSender(value: KickChatSender | null): value is KickChatSender {
  return Boolean(value?.id && value.username && value.identity);
}

export function parseChatSender(value: unknown): KickChatSender | null {
  const sender = asRecord(value);
  const identity = asRecord(sender?.identity);
  const id = Number(sender?.id);
  const username = sender?.username;

  if (!sender || !Number.isFinite(id) || typeof username !== 'string' || !identity) return null;

  return {
    id,
    username,
    slug: typeof sender.slug === 'string' ? sender.slug : username.toLowerCase(),
    identity: {
      color: typeof identity.color === 'string' ? identity.color : '#ffffff',
      badges: Array.isArray(identity.badges) ? (identity.badges as KickChatSender['identity']['badges']) : [],
      ...(Array.isArray(identity.badges_v2)
        ? { badges_v2: identity.badges_v2 as KickChatSender['identity']['badges_v2'] }
        : {}),
    },
  };
}

function normalizeMessage(message: KickChatMessageResponse, moderationSource: unknown = message): ChatMessage | null {
  if (!message.id || !message.content.trim() || !message.created_at || !isSender(message.sender)) return null;

  const moderation = getMessageModerationDetails(moderationSource);

  return {
    id: message.id,
    content: message.content,
    createdAt: message.created_at,
    sender: message.sender,
    reply: getReply(message),
    ...(moderation ? { moderationState: 'deleted' as const } : {}),
    ...(moderation?.autoModeration ? { autoModeration: moderation.autoModeration } : {}),
  };
}

export function getWireEventName(name: string): string {
  return name.replace(/^\./u, '').split('\\').at(-1) ?? name;
}

export function getMessageRef(value: unknown): string | null {
  const envelope = asRecord(value);
  const message = asRecord(envelope?.data) ?? envelope;
  const metadata = parseMetadata(message?.metadata);
  const reference = metadata?.message_ref;
  return typeof reference === 'string' && reference.trim() ? reference : null;
}

export function parseLiveChatMessage(name: string, value: unknown): ChatMessage | null {
  if (getWireEventName(name) !== 'ChatMessageEvent') return null;

  const envelope = asRecord(value);
  const message = asRecord(envelope?.data) ?? envelope;
  if (!message) return null;

  const sender = parseChatSender(message.sender);
  const id = typeof message.id === 'string' ? message.id : '';
  const content = typeof message.content === 'string' ? message.content : '';
  const createdAt = typeof message.created_at === 'string' ? message.created_at : '';
  if (message.type === 'celebration') return null;
  if (!id || !content.trim() || !createdAt || !sender) return null;

  return normalizeMessage(
    {
      id,
      chat_id: Number(message.chat_id ?? message.chatroom_id) || 0,
      user_id: Number(message.user_id ?? sender.id),
      content,
      type: typeof message.type === 'string' ? message.type : 'message',
      metadata: message.metadata,
      created_at: createdAt,
      thread_parent_id: typeof message.thread_parent_id === 'string' ? message.thread_parent_id : null,
      sender,
    },
    message,
  );
}

export function normalizeChatHistory(messages: KickChatMessageResponse[]): ChatMessage[] {
  const normalized: Array<{ source: KickChatMessageResponse; message: ChatMessage }> = [];

  for (const source of messages) {
    const message = normalizeMessage(source);
    if (message) normalized.push({ source, message });
  }

  const messagesById = new Map(normalized.map(({ message }) => [message.id, message]));

  return normalized.map(({ source, message }) => {
    if (message.reply) return message;
    const parent = source.thread_parent_id ? messagesById.get(source.thread_parent_id) : null;
    if (!parent || parent.id === message.id) return message;

    return {
      ...message,
      reply: {
        username: parent.sender.username,
        content: parent.content,
        messageId: parent.id,
        threadId: source.thread_parent_id ?? parent.id,
      },
    };
  });
}

const serverMessageIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;

export interface ConfirmedReactChatMessage {
  channel: string;
  id: string;
  message: unknown;
}

export function getConfirmedReactChatMessage(value: unknown): ConfirmedReactChatMessage | null {
  const entry = asRecord(value);
  const message = asRecord(entry?.data);
  const sender = asRecord(message?.sender);
  const id = message?.id;
  const chatroomId = Number(message?.chatroom_id ?? message?.chat_id);

  if (entry?.type !== 'message' || !message || typeof id !== 'string' || !serverMessageIdPattern.test(id)) return null;
  if (!Number.isSafeInteger(chatroomId) || chatroomId <= 0) return null;
  if (message.type !== 'message' && message.type !== 'reply') return null;
  if (message.user_id !== undefined && Number(sender?.id) !== Number(message.user_id)) return null;
  if (!parseLiveChatMessage('ChatMessageEvent', message) || !Number.isFinite(Date.parse(String(message.created_at))))
    return null;

  return { channel: `chatrooms.${String(chatroomId)}.v2`, id, message: value };
}
