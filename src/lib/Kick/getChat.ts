import type { ChatMessage } from '~/types/chat';
import { normalizeChatHistory, type KickChatMessageResponse } from '~/common/chat/messages';
import { asRecord, readString } from '~/common/objects';
import { HttpError, sleepAbortable } from '~/lib/http';
import { KickApi, kickJson } from '~/lib/Kick/request';
import { log } from '~/lib/logger';

export interface ReplayHistoryPage {
  messages: ChatMessage[];
  cursor: string | null;
}

interface ParsedChatHistory {
  messages: KickChatMessageResponse[];
  cursor: string | null;
}

let replayRequests = 0;
const replayIdleListeners = new Set<() => void>();

function parseChatHistoryPayload(value: unknown): ParsedChatHistory {
  const data = asRecord(asRecord(value)?.data);
  const messages = Array.isArray(data?.messages) ? (data.messages as KickChatMessageResponse[]) : [];
  return { messages, cursor: readString(data, 'cursor') };
}

export async function getChatHistory(channelId: number, signal?: AbortSignal): Promise<ChatMessage[]> {
  const payload = await kickJson(`${KickApi.webOrigin}/api/v1/chat/${channelId}/history`, {
    signal,
    errorLabel: 'Could not load chat history',
  });
  return normalizeChatHistory(parseChatHistoryPayload(payload).messages);
}

export async function getReplayChatHistory(
  channelId: number,
  cursorUs: string,
  signal?: AbortSignal,
): Promise<ReplayHistoryPage> {
  if (!cursorUs) throw new Error('Replay chat requires a microsecond cursor.');

  const query = new URLSearchParams({ cursor: cursorUs });
  replayRequests += 1;
  try {
    const history = await getReplayHistoryResponse(channelId, query, signal);
    log.debug('VOD chat history response', {
      cursor: cursorUs,
      messages: history.messages.length,
      firstTimestamp: history.messages[0]?.created_at ?? null,
      lastTimestamp: history.messages.at(-1)?.created_at ?? null,
      hasNextPage: Boolean(history.cursor),
    });
    return { messages: normalizeChatHistory(history.messages), cursor: history.cursor };
  } finally {
    replayRequests -= 1;
    if (!replayRequests) replayIdleListeners.forEach((listener) => listener());
  }
}

export function isRetryableReplayError(error: unknown): boolean {
  return error instanceof HttpError
    ? error.status === 429 || error.status === 408 || error.status >= 500
    : error instanceof TypeError;
}

export function getReplayRetryDelayMs(error: unknown, attempt: number): number {
  const retryAfter = error instanceof HttpError ? error.retryAfterMs : null;
  const backoff = Math.min(10_000, 600 * 2 ** Math.min(attempt, 4));
  return Math.max(400, retryAfter ?? backoff);
}

async function getReplayHistoryResponse(
  channelId: number,
  query: URLSearchParams,
  signal?: AbortSignal,
  priority: RequestPriority = 'auto',
): Promise<ParsedChatHistory> {
  const payload = await kickJson(`${KickApi.webOrigin}/api/v1/chat/${channelId}/history?${query}`, {
    signal,
    priority,
    errorLabel: 'Could not load VOD chat',
  });
  return parseChatHistoryPayload(payload);
}

/** One bounded page for timeline analysis, sharing the background replay request budget. */
export async function getReplayChatSample(
  channelId: number,
  timestamp: number,
  signal: AbortSignal,
): Promise<unknown[]> {
  const query = new URLSearchParams({ cursor: String(timestamp * 1_000) });
  for (let attempt = 0; ; attempt += 1) {
    await waitForReplayIdle(signal);
    try {
      const history = await getReplayHistoryResponse(channelId, query, signal, 'low');
      return history.messages.slice(0, 100);
    } catch (error) {
      if (signal.aborted || attempt >= 2 || !isRetryableReplayError(error)) throw error;
      await sleepAbortable(getReplayRetryDelayMs(error, attempt), signal);
    }
  }
}

/** Background indexing yields to the chat attached to playback. */
export async function getBackgroundReplayChatHistory(
  channelId: number,
  cursor: string,
  signal: AbortSignal,
): Promise<ReplayHistoryPage> {
  await waitForReplayIdle(signal);
  const history = await getReplayHistoryResponse(channelId, new URLSearchParams({ cursor }), signal, 'low');
  return {
    messages: normalizeChatHistory(history.messages),
    cursor: history.cursor,
  };
}

function waitForReplayIdle(signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  if (!replayRequests) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const cleanup = (): void => {
      replayIdleListeners.delete(ready);
      signal.removeEventListener('abort', stop);
    };
    const ready = (): void => {
      if (replayRequests) return;
      cleanup();
      resolve();
    };
    const stop = (): void => {
      cleanup();
      reject(signal.reason);
    };
    replayIdleListeners.add(ready);
    signal.addEventListener('abort', stop, { once: true });
  });
}
