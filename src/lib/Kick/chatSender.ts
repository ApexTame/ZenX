import { asRecord } from '~/common/objects';
import { hasChatSession, publishSentChatMessage } from '~/lib/Kick/realtime';
import { kickApiRequest } from '~/lib/Kick/request';

const sendTimeout = 15_000;
let lastMessageReference = 0;

interface PendingSend {
  body: string;
  response: Promise<Response>;
}

function waitForSend(response: Promise<Response>, signal?: AbortSignal | null): Promise<Response> {
  if (!signal) return response;
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = (): void => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    void response.then(
      (value) => {
        signal.removeEventListener('abort', abort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', abort);
        reject(error);
      },
    );
  });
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
    const url = new URL(request?.url ?? String(input), location.href);
    const match = url.origin === 'https://kick.com' ? url.pathname.match(/^\/api\/v2\/messages\/send\/(\d+)$/u) : null;
    const chatroomId = Number(match?.[1]);
    if ((init?.method ?? request?.method ?? 'GET').toUpperCase() !== 'POST' || !hasChatSession(chatroomId))
      return previousFetch.call(this, input, init);
    const body = typeof init?.body === 'string' ? init.body : request ? await request.clone().text() : null;
    lifecycle.signal.throwIfAborted();
    callerSignal?.throwIfAborted();
    let payload: Record<string, unknown> | null = null;
    try {
      payload = body ? asRecord(JSON.parse(body)) : null;
    } catch {
      /* Leave unfamiliar requests to Kick. */
    }
    if (!body || !payload || (payload.type !== 'message' && payload.type !== 'reply'))
      return previousFetch.call(this, input, init);
    const reference = typeof payload.message_ref === 'string' ? payload.message_ref : '';
    const key = `${chatroomId}/${reference}`;
    const existing = reference ? pending.get(key) : null;
    if (existing?.body === body) return (await waitForSend(existing.response, callerSignal)).clone();

    const controller = new AbortController();
    const abort = (): void => controller.abort(callerSignal?.reason ?? lifecycle.signal.reason);
    if (callerSignal?.aborted) abort();
    else callerSignal?.addEventListener('abort', abort, { once: true });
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
export async function sendChatMessage(chatroomId: number, content: string, signal?: AbortSignal): Promise<void> {
  if (!Number.isSafeInteger(chatroomId) || chatroomId <= 0 || !content.trim()) throw new Error('Invalid chat message.');
  const deadline = AbortSignal.timeout(sendTimeout);
  const requestSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const response = await kickApiRequest(
    `https://kick.com/api/v2/messages/send/${chatroomId}`,
    {
      method: 'POST',
      body: JSON.stringify({ content, type: 'message', message_ref: createMessageReference() }),
    },
    requestSignal,
  );
  // Also support feature sends when rebuilt chat is disabled.
  const result: unknown = await response.json();
  const status = asRecord(asRecord(result)?.status);
  if (status?.error === true)
    throw new Error(typeof status.message === 'string' ? status.message : 'Could not send message.');
}
