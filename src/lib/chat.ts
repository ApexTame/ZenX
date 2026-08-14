import type {
  ChatMessage,
  ChatReply,
  KickChatHistoryResponse,
  KickChatMessageResponse,
  KickChatSender,
} from '~/types/chat';
import type { ReplayHistoryPage } from '~/types/playback';
import { asRecord } from '~/common/objects';
import { getMessageModerationDetails } from '~/common/autoModeration';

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
  const metadata = parseMetadata(message.metadata);
  const originalMessage = metadata?.original_message;
  const originalSender = metadata?.original_sender;
  const content = getString(originalMessage, 'content');

  if (!content) return null;

  return {
    username: getString(originalSender, 'username') ?? 'Unknown',
    content,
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
    if (!parent) return message;

    return {
      ...message,
      reply: { username: parent.sender.username, content: parent.content },
    };
  });
}

export async function getChatHistory(channelId: number, signal?: AbortSignal): Promise<ChatMessage[]> {
  const response = await fetch(`https://web.kick.com/api/v1/chat/${channelId}/history`, {
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'X-App-Platform': 'web',
    },
    signal,
  });

  if (!response.ok) {
    throw new Error(`Could not load chat history (${response.status}).`);
  }

  const history = (await response.json()) as KickChatHistoryResponse;
  return normalizeChatHistory(Array.isArray(history.data?.messages) ? history.data.messages : []);
}

export async function getReplayChatHistory(
  channelId: number,
  startTime: string | null,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<ReplayHistoryPage> {
  if (!startTime && !cursor) throw new Error('Replay chat requires a start time or cursor.');

  const query = new URLSearchParams(cursor ? { cursor } : { start_time: startTime ?? '' });
  const response = await fetch(`https://web.kick.com/api/v1/chat/${channelId}/history?${query}`, {
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'X-App-Platform': 'web',
    },
    signal,
  });
  if (!response.ok) throw new Error(`Could not load VOD chat (${response.status}).`);

  const history = (await response.json()) as KickChatHistoryResponse;
  return {
    messages: normalizeChatHistory(Array.isArray(history.data?.messages) ? history.data.messages : []),
    cursor: history.data?.cursor || null,
  };
}
