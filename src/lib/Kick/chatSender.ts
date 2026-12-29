import { asRecord } from '~/common/objects';
import { raceAbort } from '~/lib/http';
import {
  hasAnyChatSession,
  hasChatSession,
  ignoreOptimisticChatMessageId,
  publishSentChatMessage,
} from '~/lib/Kick/realtime';
import { KickApi, kickJson } from '~/lib/Kick/request';

const sendTimeout = 15_000;
const v1SendPathPattern = /^\/api\/v1\/channels\/\d+\/chat\/messages(?:\/[^/]+\/reply)?$/u;
let lastMessageReference = 0;

interface PendingSend {
  body: string;
  response: Promise<Response>;
}

function parseJsonRecord(body: string | null): Record<string, unknown> | null {
  if (!body) return null;
  try {
    return asRecord(JSON.parse(body));
  } catch {
    return null;
  }
}

function createMessageReference(): string {
  lastMessageReference = Math.max(Date.now(), lastMessageReference + 1);
  return String(lastMessageReference);
}

/** Keep Kick's editor, restrictions and reply handling; own its actual message delivery. */
export function interceptChatSender(): () => void {
  const previousFetch = window.fetch;
  const lifecycle = new AbortController();
  const pending = new Map<string, PendingSend>();
  const senderFetch: typeof fetch = async function (this: Window, input, init): Promise<Response> {
    if (lifecycle.signal.aborted) return previousFetch.call(this, input, init);
    const request = input instanceof Request ? input : null;
    const callerSignal = init?.signal ?? request?.signal;
    if ((init?.method ?? request?.method ?? 'GET').toUpperCase() !== 'POST')
      return previousFetch.call(this, input, init);
    const url = new URL(request?.url ?? String(input), location.href);
    const isV1Send = url.origin === KickApi.webOrigin && v1SendPathPattern.test(url.pathname);
    if (init?.body != null && typeof init.body !== 'string') return previousFetch.call(this, input, init);
    const match = url.origin === KickApi.origin ? url.pathname.match(/^\/api\/v2\/messages\/send\/(\d+)$/u) : null;
    const chatroomId = Number(match?.[1]);
    if (isV1Send ? !hasAnyChatSession() : !hasChatSession(chatroomId)) return previousFetch.call(this, input, init);

    const body = typeof init?.body === 'string' ? init.body : request ? await request.clone().text() : null;
    lifecycle.signal.throwIfAborted();
    callerSignal?.throwIfAborted();
    const payload = parseJsonRecord(body);
    if (isV1Send) {
      const reference =
        typeof payload?.client_ref === 'string'
          ? payload.client_ref
          : typeof payload?.message_ref === 'string'
            ? payload.message_ref
            : '';
      if (reference) ignoreOptimisticChatMessageId(reference);
      return previousFetch.call(this, input, init);
    }

    if (!body || !payload || (payload.type !== 'message' && payload.type !== 'reply'))
      return previousFetch.call(this, input, init);
    const reference = typeof payload.message_ref === 'string' ? payload.message_ref : '';
    if (reference) ignoreOptimisticChatMessageId(reference);
    const key = `${chatroomId}/${reference}`;
    const existing = reference ? pending.get(key) : null;
    if (existing?.body === body) return (await raceAbort(existing.response, callerSignal)).clone();

    const controller = new AbortController();
    const abort = (): void => controller.abort(callerSignal?.reason ?? lifecycle.signal.reason);
    callerSignal?.addEventListener('abort', abort, { once: true });
    lifecycle.signal.addEventListener('abort', abort, { once: true });
    const timer = window.setTimeout(
      () => controller.abort(new DOMException('Message send timed out', 'TimeoutError')),
      sendTimeout,
    );
    const response = (async (): Promise<Response> => {
      try {
        // A timeout may mean Kick accepted the POST. Never retry it automatically.
        const result = await previousFetch.call(this, input, { ...init, signal: controller.signal });
        if (result.ok) {
          try {
            const confirmed: unknown = await result.clone().json();
            if (!lifecycle.signal.aborted && !controller.signal.aborted) publishSentChatMessage(chatroomId, confirmed);
          } catch {
            /* The original response remains available to Kick's mutation. */
          }
        }
        return result;
      } finally {
        window.clearTimeout(timer);
        callerSignal?.removeEventListener('abort', abort);
        lifecycle.signal.removeEventListener('abort', abort);
      }
    })();
    const entry = { body, response };
    if (reference) pending.set(key, entry);
    try {
      return (await response).clone();
    } finally {
      if (pending.get(key) === entry) pending.delete(key);
    }
  };
  window.fetch = senderFetch;
  return (): void => {
    lifecycle.abort();
    pending.clear();
    if (window.fetch === senderFetch) window.fetch = previousFetch;
  };
}

/** Feature sends use the same endpoint and confirmation path as the native input. */
export async function sendChatMessage(
  chatroomId: number,
  content: string,
  signal?: AbortSignal,
  claim?: () => boolean,
): Promise<void> {
  if (!Number.isSafeInteger(chatroomId) || chatroomId <= 0 || !content.trim()) throw new Error('Invalid chat message.');
  const result = await kickJson(`${KickApi.origin}/api/v2/messages/send/${chatroomId}`, {
    method: 'POST',
    auth: true,
    xsrf: true,
    json: { content, type: 'message', message_ref: createMessageReference() },
    timeoutMs: sendTimeout,
    signal,
    // Authorization can take several seconds. Claim an automatic reply only at dispatch.
    request: claim
      ? (input, init) => {
          if (!claim()) throw new DOMException('Message is no longer eligible.', 'AbortError');
          return fetch(input, init);
        }
      : undefined,
  });
  // Also support feature sends when rebuilt chat is disabled.
  const status = asRecord(asRecord(result)?.status);
  if (status?.error === true) {
    throw new Error(typeof status.message === 'string' ? status.message : 'Could not send message.');
  }
}
