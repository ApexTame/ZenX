import { asRecord } from '~/common/objects';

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
