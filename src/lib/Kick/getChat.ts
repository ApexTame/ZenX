import type { ChatMessage, KickChatHistoryResponse } from '~/types/chat';
import type { ReplayHistoryPage } from '~/types/playback';
import { normalizeChatHistory } from '~/common/chat/messages';
import { log } from '~/lib/logger';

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
  const messages = Array.isArray(history.data?.messages) ? history.data.messages : [];
  log.debug('VOD chat history response', {
    startTime,
    paginated: Boolean(cursor),
    messages: messages.length,
    firstTimestamp: messages[0]?.created_at ?? null,
    lastTimestamp: messages.at(-1)?.created_at ?? null,
    hasNextPage: Boolean(history.data?.cursor),
  });
  return {
    messages: normalizeChatHistory(messages),
    cursor: history.data?.cursor || null,
  };
}
