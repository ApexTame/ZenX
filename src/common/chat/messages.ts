import type { ChatMessage, ChatReply, KickChatMessageResponse, KickChatSender } from '~/types/chat';
import { asRecord } from '~/common/objects';
import { getMessageModerationDetails } from '~/common/chat/moderation';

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

function parseSender(value: unknown): KickChatSender | null {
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

function getWireEventName(name: string): string {
  return name.replace(/^\./u, '').split('\\').at(-1) ?? name;
}

export function parseLiveChatMessage(name: string, value: unknown): ChatMessage | null {
  if (getWireEventName(name) !== 'ChatMessageEvent') return null;

  const envelope = asRecord(value);
  const message = asRecord(envelope?.data) ?? envelope;
  if (!message) return null;

  const sender = parseSender(message.sender);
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

function isPositiveInteger(value: unknown): boolean {
  const number = Number(value);
  return Number.isInteger(number) && number > 0;
}

export function getConfirmedReactChatMessage(value: unknown): ConfirmedReactChatMessage | null {
  const entry = asRecord(value);
  const message = asRecord(entry?.data);
  const metadata = asRecord(message?.metadata);
  const sender = asRecord(message?.sender);
  const identity = asRecord(sender?.identity);
  const id = message?.id;
  const chatroomId = message?.chatroom_id ?? message?.chat_id;
  const content = message?.content;
  const createdAt = message?.created_at;
  const messageType = message?.type;
  const messageReference = metadata?.message_ref;

  if (entry?.type !== 'message' || !message || typeof id !== 'string' || !serverMessageIdPattern.test(id)) return null;
  if (!isPositiveInteger(chatroomId) || !isPositiveInteger(message?.user_id)) return null;
  if (
    typeof content !== 'string' ||
    !content.trim() ||
    typeof createdAt !== 'string' ||
    !Number.isFinite(Date.parse(createdAt))
  ) {
    return null;
  }
  if (messageType !== 'message' && messageType !== 'reply') return null;
  if (typeof messageReference !== 'string' || !/^\d+$/u.test(messageReference)) return null;
  if (
    !sender ||
    Number(sender.id) !== Number(message.user_id) ||
    typeof sender.username !== 'string' ||
    !sender.username
  ) {
    return null;
  }
  if (!identity || !Array.isArray(identity.badges)) return null;
  if (message.thread_parent_id !== null && typeof message.thread_parent_id !== 'string') return null;

  return { channel: `chatrooms.${String(chatroomId)}.v2`, id, message: value };
}

export interface ChatMessageArbiter {
  accept: (messageId: string) => boolean;
}

export function createChatMessageArbiter(
  maximumMessageIds = 2_000,
  initialMessageIds: string[] = [],
): ChatMessageArbiter {
  const messageIds = new Set(initialMessageIds.slice(-maximumMessageIds));

  return {
    accept: (messageId): boolean => {
      if (!messageId || messageIds.has(messageId)) return false;

      messageIds.add(messageId);
      if (messageIds.size > maximumMessageIds) {
        const oldestMessageId = messageIds.values().next().value;
        if (oldestMessageId) messageIds.delete(oldestMessageId);
      }
      return true;
    },
  };
}
