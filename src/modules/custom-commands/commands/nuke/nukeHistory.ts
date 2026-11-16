import type { ChatTimeline } from '~/common/chat/chatTimeline';
import type { ChatMessage, ChatModerationState } from '~/types/chat';
import type { ChatModerationAction } from '~/types/events';
import { NUKE_HISTORY_SECONDS } from './nukeMatching';

/** Retains fifteen minutes of received chat independently of the visible feed. */
export function createNukeHistory(timeline: ChatTimeline) {
  let messages = new Map<string, ChatMessage>();
  let newestTimestamp = 0;
  let disposed = false;

  const prune = (): void => {
    const cutoff = Date.now() - NUKE_HISTORY_SECONDS * 1000;
    for (const [id, message] of messages) {
      if (Date.parse(message.createdAt) >= cutoff) break;
      messages.delete(id);
    }
    if (!messages.size) newestTimestamp = 0;
  };

  const collect = (incoming: ChatMessage[]): void => {
    if (disposed) return;
    let reorder = false;
    const now = Date.now();
    const cutoff = now - NUKE_HISTORY_SECONDS * 1000;
    for (const message of incoming) {
      if (!message.id) continue;
      const timestamp = Date.parse(message.createdAt);
      if (!Number.isFinite(timestamp) || timestamp < cutoff || timestamp > now) continue;
      if (!messages.has(message.id) && timestamp < newestTimestamp) reorder = true;
      newestTimestamp = Math.max(newestTimestamp, timestamp);
      messages.set(message.id, message);
    }
    // Reconnect history can arrive behind live messages. Evict by message time.
    if (reorder)
      messages = new Map(
        [...messages].sort((first, second) => Date.parse(first[1].createdAt) - Date.parse(second[1].createdAt)),
      );
    prune();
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
  const timer = setInterval(prune, 30_000);

  return {
    getMessage: (id: string): ChatMessage | undefined => {
      prune();
      return messages.get(id);
    },
    getMessages: (): ChatMessage[] => {
      prune();
      return [...messages.values()];
    },
    dispose: (): void => {
      if (disposed) return;
      disposed = true;
      stopMessages();
      stopModeration();
      clearInterval(timer);
      messages.clear();
      newestTimestamp = 0;
    },
  };
}

export type NukeHistory = ReturnType<typeof createNukeHistory>;
