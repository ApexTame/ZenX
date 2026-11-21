import type { ChatMessage, KickChatHistoryResponse } from '~/types/chat';
import type { ReplayHistoryPage } from '~/types/playback';
import { normalizeChatHistory } from '~/common/chat/messages';
import { log } from '~/lib/logger';

let replayRequests = 0;
const replayIdleListeners = new Set<() => void>();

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

  // Kick's cursor is a Unix timestamp in microseconds. Starting here returns preceding
  // messages even when start_time would return an empty page without a cursor.
  const query = new URLSearchParams({ cursor: cursor ?? String(Date.parse(startTime ?? '') * 1_000) });
  replayRequests += 1;
  try {
    const history = await getReplayHistoryResponse(channelId, query, signal);
    const messages = Array.isArray(history.data?.messages) ? history.data.messages : [];
    log.debug('VOD chat history response', {
      startTime,
      paginated: Boolean(cursor),
      messages: messages.length,
      firstTimestamp: messages[0]?.created_at ?? null,
      lastTimestamp: messages.at(-1)?.created_at ?? null,
      hasNextPage: Boolean(history.data?.cursor),
    });
    return { messages: normalizeChatHistory(messages), cursor: history.data?.cursor || null };
  } finally {
    replayRequests -= 1;
    if (!replayRequests) replayIdleListeners.forEach((listener) => listener());
  }
}

class ReplayHistoryError extends Error {
  readonly status: number;
  readonly retryAfterMs: number | null;

  constructor(status: number, retryAfterMs: number | null) {
    super(`Could not load VOD chat (${status}).`);
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

function parseRetryAfterMs(header: string | null): number | null {
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(10_000, Math.round(seconds * 1_000));
  const at = Date.parse(header);
  return Number.isFinite(at) ? Math.min(10_000, Math.max(0, at - Date.now())) : null;
}

function sleepAbortable(ms: number, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = (): void => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}

async function getReplayHistoryResponse(
  channelId: number,
  query: URLSearchParams,
  signal?: AbortSignal,
  priority: RequestPriority = 'auto',
): Promise<KickChatHistoryResponse> {
  const response = await fetch(`https://web.kick.com/api/v1/chat/${channelId}/history?${query}`, {
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'X-App-Platform': 'web',
    },
    signal,
    priority,
  });
  if (!response.ok) {
    throw new ReplayHistoryError(response.status, parseRetryAfterMs(response.headers.get('Retry-After')));
  }

  return (await response.json()) as KickChatHistoryResponse;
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
      const messages = Array.isArray(history.data?.messages) ? history.data.messages : [];
      return messages.slice(0, 100);
    } catch (error) {
      if (signal.aborted || attempt >= 2) throw error;
      const retryable =
        error instanceof ReplayHistoryError
          ? error.status === 429 || error.status === 408 || error.status >= 500
          : error instanceof TypeError;
      if (!retryable) throw error;
      const baseDelay =
        error instanceof ReplayHistoryError && error.retryAfterMs !== null ? error.retryAfterMs : 600 * (attempt + 1);
      await sleepAbortable(Math.max(400, baseDelay), signal);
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
    messages: normalizeChatHistory(history.data?.messages ?? []),
    cursor: history.data?.cursor || null,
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
