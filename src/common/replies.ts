import type { ReplyTarget } from '~/types/chat';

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
