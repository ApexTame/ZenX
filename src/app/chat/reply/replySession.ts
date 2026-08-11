import type { ChatMessage, ReplyTarget } from '~/types/chat';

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
