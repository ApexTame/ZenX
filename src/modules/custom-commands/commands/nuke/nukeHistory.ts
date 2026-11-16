import type { ChatTimeline } from '~/common/chat/chatTimeline';
import type { ChatMessage, ChatModerationState } from '~/types/chat';
import type { ChatModerationAction } from '~/types/events';

export const NukeHistoryLimit = 5_000;

/** Retains received/loaded messages independently of the visible chat limit. */
export function createNukeHistory(timeline: ChatTimeline) {
  let messages = new Map<string, ChatMessage>();
  let newestTimestamp = 0;
  let disposed = false;

  const collect = (incoming: ChatMessage[]): void => {
    if (disposed) return;
    let reorder = false;
    for (const message of incoming) {
      if (!message.id) continue;
      const timestamp = Date.parse(message.createdAt);
      if (!Number.isFinite(timestamp)) continue;
      if (!messages.has(message.id) && timestamp < newestTimestamp) reorder = true;
      newestTimestamp = Math.max(newestTimestamp, timestamp);
      messages.set(message.id, message);
    }
    // Reconnect history can arrive behind live messages. Evict by message time.
    if (reorder)
      messages = new Map(
        [...messages].sort((first, second) => Date.parse(first[1].createdAt) - Date.parse(second[1].createdAt)),
      );
    while (messages.size > NukeHistoryLimit) {
      const oldestId = messages.keys().next().value;
      if (oldestId === undefined) break;
      messages.delete(oldestId);
    }
  };

  const moderate = (action: ChatModerationAction): void => {
    if (disposed) return;
    if (action.kind === 'clear') {
      if (!action.prevented) {
        messages.clear();
        newestTimestamp = 0;
      }
      return;
    }
    const state: ChatModerationState | null =
      action.kind === 'deleted'
        ? 'deleted'
        : action.kind === 'ban'
          ? 'banned'
          : action.kind === 'timeout'
            ? 'timedout'
            : null;
    for (const [id, message] of messages) {
      const matches =
        action.kind === 'deleted'
          ? id === action.messageId
          : message.sender.username.toLocaleLowerCase() === action.username.toLocaleLowerCase();
      if (!matches || message.moderationState === 'deleted') continue;
      messages.set(id, {
        ...message,
        ...(state ? { moderationState: state } : {}),
        ...(state !== 'deleted' ? { moderationActive: state !== null } : {}),
      });
    }
  };

  const stopMessages = timeline.subscribeMessages(collect);
  const stopModeration = timeline.subscribeModeration(moderate);

  return {
    getMessage: (id: string): ChatMessage | undefined => messages.get(id),
    getMessages: (): ChatMessage[] => [...messages.values()],
    dispose: (): void => {
      if (disposed) return;
      disposed = true;
      stopMessages();
      stopModeration();
      messages.clear();
      newestTimestamp = 0;
    },
  };
}

export type NukeHistory = ReturnType<typeof createNukeHistory>;
