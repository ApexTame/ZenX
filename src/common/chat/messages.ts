import type { ChatMessage, ChatReply, KickChatBadge, KickChatBadgeImage, KickChatSender } from '~/types/chat';
import { asRecord, unwrapRecord, parseRecord } from '~/common/objects';
import { getMessageModerationDetails } from '~/common/chat/moderation';

function getString(value: unknown, key: string): string | null {
  const property = asRecord(value)?.[key];
  return typeof property === 'string' ? property : null;
}

function getReply(message: Record<string, unknown>): ChatReply | null {
  const threadId = getString(message, 'thread_parent_id');
  if (threadId === message.id) return null;
  if (message.type !== 'reply' && !threadId) return null;

  const metadata = parseRecord(message.metadata);
  const originalMessage = metadata?.original_message;
  const originalSender = metadata?.original_sender;
  const originalId = getString(originalMessage, 'id');
  const content = getString(originalMessage, 'content');

  if (!content || originalId === message.id) return null;

  return {
    username: getString(originalSender, 'username') ?? 'Unknown',
    content,
    ...(originalId ? { messageId: originalId } : {}),
    ...(threadId ? { threadId } : {}),
  };
}

function isImageBadge(value: unknown): value is KickChatBadgeImage {
  const badge = asRecord(value);
  return (
    typeof badge?.name === 'string' &&
    typeof badge.badge_type === 'string' &&
    typeof badge.image_url === 'string' &&
    Boolean(badge.image_url.trim())
  );
}

export function parseChatSender(value: unknown): KickChatSender | null {
  const sender = asRecord(value);
  const identity = asRecord(sender?.identity);
  const id = typeof sender?.id === 'string' ? Number(sender.id) : sender?.id;
  const username = sender?.username;

  if (
    !sender ||
    typeof id !== 'number' ||
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    typeof username !== 'string' ||
    !username.trim() ||
    !identity
  )
    return null;

  // Missing artwork or labels must not remove a protected role from moderation checks.
  const badges: KickChatBadge[] = [];
  const badgesV2: KickChatBadgeImage[] = [];
  let fallbackBadgeNamesV2: string[] | undefined;
  if (Array.isArray(identity.badges)) {
    for (const entry of identity.badges) {
      const type = getString(entry, 'type');
      if (!type) continue;
      badges.push(typeof entry.text === 'string' ? entry : { type, text: type });
    }
  }
  if (Array.isArray(identity.badges_v2)) {
    for (const entry of identity.badges_v2) {
      if (isImageBadge(entry)) badgesV2.push(entry);
      else {
        const name = getString(entry, 'name');
        const type = getString(entry, 'badge_type') || name;
        if (type) badges.push({ type, text: name || type });
        // Preserve the V2 name as a role when the display fallback already carries a different type.
        if (name && name !== type) (fallbackBadgeNamesV2 ??= []).push(name);
      }
    }
  }
  return {
    id,
    username,
    slug: typeof sender.slug === 'string' ? sender.slug : username.toLowerCase(),
    identity: {
      color: typeof identity.color === 'string' ? identity.color : '#ffffff',
      badges,
      ...(Array.isArray(identity.badges_v2) ? { badges_v2: badgesV2 } : {}),
      ...(fallbackBadgeNamesV2 ? { fallbackBadgeNamesV2 } : {}),
    },
  };
}

function normalizeMessage(message: Record<string, unknown>): ChatMessage | null {
  const { id, content, created_at: createdAt } = message;
  if (
    typeof id !== 'string' ||
    !id.trim() ||
    typeof content !== 'string' ||
    !content.trim() ||
    typeof createdAt !== 'string' ||
    !createdAt
  )
    return null;
  const sender = parseChatSender(message.sender);
  if (!sender) return null;
  const moderation = getMessageModerationDetails(message);

  return {
    id,
    content,
    createdAt,
    sender,
    reply: getReply(message),
    ...(moderation ? { moderationState: 'deleted' as const } : {}),
    ...(moderation?.autoModeration ? { autoModeration: moderation.autoModeration } : {}),
  };
}

export function getWireEventName(name: string): string {
  return name.replace(/^\./u, '').split('\\').at(-1) ?? name;
}

export function getMessageRef(value: unknown): string | null {
  const message = unwrapRecord(value);
  const metadata = parseRecord(message?.metadata);
  const reference = metadata?.message_ref;
  return typeof reference === 'string' && reference.trim() ? reference : null;
}

export function parseLiveChatMessage(name: string, value: unknown): ChatMessage | null {
  if (getWireEventName(name) !== 'ChatMessageEvent') return null;

  const message = unwrapRecord(value);
  return message && message.type !== 'celebration' ? normalizeMessage(message) : null;
}

export function normalizeChatHistory(messages: unknown[]): ChatMessage[] {
  const normalized: Array<{ threadId: string | null; message: ChatMessage }> = [];

  for (const value of messages) {
    const source = asRecord(value);
    if (!source) continue;
    const message = normalizeMessage(source);
    if (message && Number.isFinite(Date.parse(message.createdAt))) {
      normalized.push({ threadId: getString(source, 'thread_parent_id'), message });
    }
  }

  const messagesById = new Map(normalized.map(({ message }) => [message.id, message]));

  return normalized.map(({ threadId, message }) => {
    if (message.reply) return message;
    const parent = threadId ? messagesById.get(threadId) : null;
    if (!parent || parent.id === message.id) return message;

    return {
      ...message,
      reply: {
        username: parent.sender.username,
        content: parent.content,
        messageId: parent.id,
        threadId: parent.id,
      },
    };
  });
}

const serverMessageIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;

export interface ConfirmedReactChatMessage {
  channel: string;
  id: string;
  message: ChatMessage;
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
  const parsed = parseLiveChatMessage('ChatMessageEvent', message);
  if (!parsed || !Number.isFinite(Date.parse(parsed.createdAt))) return null;

  return { channel: `chatrooms.${String(chatroomId)}.v2`, id, message: parsed };
}
