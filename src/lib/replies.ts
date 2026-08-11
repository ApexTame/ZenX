import { addReplyMetadata } from '~/common/replies';
import { restoreReply, takeReply } from '~/app/chat/reply/replySession';
import type { ReplyTarget } from '~/types/chat';
import { captureKickAuthorization, readRequestAuthorization } from '~/lib/kickAuth';

let installed = false;

function getRequestDetails(input: RequestInfo | URL, init?: RequestInit): { method: string; url: string } {
  return {
    method: init?.method ?? (input instanceof Request ? input.method : 'GET'),
    url: typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
  };
}

function isChatSendRequest(input: RequestInfo | URL, init?: RequestInit): boolean {
  const request = getRequestDetails(input, init);
  if (request.method.toUpperCase() !== 'POST') return false;
  return request.url.includes('/chatroom') || request.url.includes('/chat') || request.url.includes('/message');
}

async function readRequestBody(input: RequestInfo | URL, init?: RequestInit): Promise<Record<string, unknown> | null> {
  const rawBody =
    typeof init?.body === 'string' ? init.body : input instanceof Request ? await input.clone().text() : null;
  if (!rawBody) return null;

  try {
    const body: unknown = JSON.parse(rawBody);
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function attachReply(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<{ init: RequestInit | undefined; reply: ReplyTarget | null }> {
  if (!isChatSendRequest(input, init)) return { init, reply: null };

  const body = await readRequestBody(input, init);
  if (!body || (!body.content && !body.message)) return { init, reply: null };

  const reply = takeReply();
  if (!reply) return { init, reply: null };

  return {
    init: { ...init, body: JSON.stringify(addReplyMetadata(body, reply)) },
    reply,
  };
}

export function interceptChatReplies(): void {
  if (installed) return;
  installed = true;

  const nativeFetch = window.fetch;
  window.fetch = async function replyFetch(input, init): Promise<Response> {
    const request = await attachReply(input, init);
    const requestAuthorization = readRequestAuthorization(input, request.init);

    try {
      const response = await nativeFetch.call(this, input, request.init);
      if (response.ok) captureKickAuthorization(requestAuthorization);
      if (request.reply && !response.ok) restoreReply(request.reply);
      return response;
    } catch (error) {
      if (request.reply) restoreReply(request.reply);
      throw error;
    }
  };
}
