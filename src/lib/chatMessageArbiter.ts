export interface ChatMessageArbiter {
  accept: (messageId: string) => boolean;
}

export function createChatMessageArbiter(
  maximumMessageIds = 2_000,
  initialMessageIds: string[] = [],
): ChatMessageArbiter {
  const messageIds = new Set(initialMessageIds.slice(-maximumMessageIds));

  return {
    accept: (messageId): boolean => {
      if (!messageId || messageIds.has(messageId)) return false;

      messageIds.add(messageId);
      if (messageIds.size > maximumMessageIds) {
        const oldestMessageId = messageIds.values().next().value;
        if (oldestMessageId) messageIds.delete(oldestMessageId);
      }
      return true;
    },
  };
}
