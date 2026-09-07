import type { ChatMessage, ReplyTarget } from '~/types/chat';
import { captureKickAuthorization, readRequestAuthorization } from '~/lib/Kick/request';

type ReplyListener = () => void;

let currentReply: ReplyTarget | null = null;
const listeners = new Set<ReplyListener>();

function updateReply(reply: ReplyTarget | null): void {
  currentReply = reply;
  listeners.forEach((listener) => listener());
}

export function subscribeToReply(listener: ReplyListener): () => void {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
}

export function getReply(): ReplyTarget | null {
  return currentReply;
}

export function startReply(message: ChatMessage): void {
  updateReply({
    messageId: message.id,
    userId: message.sender.id,
    username: message.sender.username,
    content: message.content,
    createdAt: message.createdAt,
    color: message.sender.identity.color || '#ffffff',
  });

  document.querySelector<HTMLElement>('#chat-input-wrapper [contenteditable]')?.focus();
}

export function cancelReply(): void {
  updateReply(null);
}

export function takeReply(): ReplyTarget | null {
  const reply = currentReply;
  if (reply) updateReply(null);
  return reply;
}

export function restoreReply(reply: ReplyTarget): void {
  if (!currentReply) updateReply(reply);
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) return { ...(value as Record<string, unknown>) };

  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { ...(parsed as Record<string, unknown>) };
      }
    } catch {
      return {};
    }
  }

  return {};
}

export function addReplyMetadata(body: Record<string, unknown>, target: ReplyTarget): Record<string, unknown> {
  return {
    ...body,
    type: 'reply',
    thread_parent_id: target.messageId,
    metadata: {
      ...asRecord(body.metadata),
      original_message: {
        id: target.messageId,
        content: target.content,
      },
      original_sender: {
        id: target.userId,
        username: target.username,
      },
      message_ref: String(Date.now()),
    },
  };
}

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
