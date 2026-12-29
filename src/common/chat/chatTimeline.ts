import { setMessageDeletion, setUserModeration } from '~/common/chat/chatFeed';
import type { ChatMessage, ChatModerationState, KickChatSender } from '~/types/chat';
import type { ChatFeedItem, ChatModerationAction } from '~/types/events';
import type { UserCardMessage } from '~/types/user';

type Listener = () => void;
type MessageListener = (messages: ChatMessage[], replacements?: ReadonlyMap<string, string>) => void;
type MessageModerationListener = (
  message: ChatMessage,
  state: ChatModerationState | null,
  source: 'local' | 'history',
) => void;
type FeedUpdate = (items: ChatFeedItem[]) => ChatFeedItem[];

const maximumFeedItems = 1_000;

/** A session's feed and participant index. React subscribes where the data is used. */
export function createChatTimeline() {
  let items: ChatFeedItem[] = [];
  let knownMessageIds = new Set<string>();
  let firstLiveMessageId: string | null = null;
  let liveBoundaryPassed = false;
  let participants = new Map<string, ChatMessage>();
  let participantNames = new Map<string, { username: string; color: string }>();
  const listeners = new Set<Listener>();
  const moderationListeners = new Set<(action: ChatModerationAction) => void>();
  const messageModerationListeners = new Set<MessageModerationListener>();
  const messageListeners = new Set<MessageListener>();
  const pendingReplacements = new Map<string, string>();
  let messageReferences = new Map<string, ChatMessage>();
  const participantListeners = new Map<string, Set<Listener>>();
  const histories = new Map<number, { messages: UserCardMessage[]; items: ChatMessage[]; listeners: Set<Listener> }>();

  const notifyMessages = (messages: ChatMessage[]): void => {
    if (!messageListeners.size || !messages.length) return;
    let replacements: Map<string, string> | undefined;
    if (pendingReplacements.size) {
      for (const { id } of messages) {
        const previous = pendingReplacements.get(id);
        if (!previous) continue;
        replacements ??= new Map();
        replacements.set(id, previous);
        pendingReplacements.delete(id);
      }
    }
    messageListeners.forEach((listener) => listener(messages, replacements));
  };

  const updateHistory = (userId: number): void => {
    const history = histories.get(userId);
    if (!history) return;
    let live = liveBoundaryPassed;
    const messages: UserCardMessage[] = [];
    const sources: ChatMessage[] = [];
    for (const item of items) {
      if (item.kind !== 'message') continue;
      const message = item.message;
      if (message.id === firstLiveMessageId) live = true;
      if (message.sender.id !== userId) continue;
      sources.push(message);
      messages.push({
        id: message.id,
        content: message.content,
        createdAt: message.createdAt,
        sender: message.sender,
        reply: message.reply,
        moderationState: message.moderationState,
        moderationActive: message.moderationActive,
        session: live,
      });
    }
    if (
      sources.length === history.items.length &&
      sources.every(
        (message, index) =>
          message === history.items[index] && messages[index]?.session === history.messages[index]?.session,
      )
    )
      return;
    history.items = sources;
    history.messages = messages;
    history.listeners.forEach((listener) => listener());
  };

  const publish = (nextItems: ChatFeedItem[]): void => {
    if (nextItems === items) return;
    items = nextItems;
    const nextKnownIds = new Set<string>();
    const nextParticipants = new Map<string, ChatMessage>();
    const nextReferences = messageListeners.size ? new Map<string, ChatMessage>() : messageReferences;
    const changedMessages: ChatMessage[] = [];
    for (const item of items) {
      if (item.kind !== 'message') continue;
      nextKnownIds.add(item.id);
      nextParticipants.set(item.message.sender.username.toLowerCase(), item.message);
      if (messageListeners.size) {
        nextReferences.set(item.id, item.message);
        if (messageReferences.get(item.id) !== item.message || pendingReplacements.has(item.id)) {
          changedMessages.push(item.message);
        }
      }
    }
    // markLive can run before the first live batch is published.
    if (
      firstLiveMessageId &&
      !nextKnownIds.has(firstLiveMessageId) &&
      (!items.length || knownMessageIds.has(firstLiveMessageId))
    ) {
      liveBoundaryPassed = true;
    }
    if (!items.length) pendingReplacements.clear();
    knownMessageIds = nextKnownIds;
    messageReferences = nextReferences;
    notifyMessages(changedMessages);
    participants = nextParticipants;
    const previousNames = participantNames;
    participantNames = new Map();
    for (const [key, { sender }] of participants) {
      const previous = previousNames.get(key);
      participantNames.set(
        key,
        previous?.username === sender.username && previous.color === sender.identity.color
          ? previous
          : { username: sender.username, color: sender.identity.color },
      );
    }
    for (const [username, subscribers] of participantListeners) {
      if (previousNames.get(username) !== participantNames.get(username)) subscribers.forEach((listener) => listener());
    }
    for (const userId of histories.keys()) updateHistory(userId);
    listeners.forEach((listener) => listener());
  };

  const appendMessages = (batch: ChatMessage[], limit = maximumFeedItems): void => {
    if (!batch.length) return;
    const cap = Math.max(1, Math.min(maximumFeedItems, Math.floor(limit)));
    const additions: ChatFeedItem[] = [];
    const addedMessages: ChatMessage[] = [];
    const changedParticipants = participantListeners.size ? new Set<string>() : null;
    const touchedUsers = histories.size ? new Set<number>() : null;

    for (const message of batch) {
      if (knownMessageIds.has(message.id)) continue;
      knownMessageIds.add(message.id);
      additions.push({ kind: 'message', id: message.id, message });
      addedMessages.push(message);

      const key = message.sender.username.toLowerCase();
      participants.set(key, message);
      const previous = participantNames.get(key);
      if (
        !previous ||
        previous.username !== message.sender.username ||
        previous.color !== message.sender.identity.color
      ) {
        participantNames.set(key, { username: message.sender.username, color: message.sender.identity.color });
        if (changedParticipants && participantListeners.has(key)) changedParticipants.add(key);
      }
      if (messageListeners.size) messageReferences.set(message.id, message);
      if (touchedUsers && histories.has(message.sender.id)) touchedUsers.add(message.sender.id);
    }

    if (!additions.length) return;

    const total = items.length + additions.length;
    if (total > cap) {
      const overflow = total - cap;
      for (let index = 0; index < overflow; index++) {
        const evicted = index < items.length ? items[index] : additions[index - items.length];
        if (evicted?.kind === 'message') {
          if (evicted.id === firstLiveMessageId) liveBoundaryPassed = true;
          knownMessageIds.delete(evicted.id);
          if (messageListeners.size) messageReferences.delete(evicted.id);
          // Evictions run oldest first, so losing a sender's latest message removes their last row.
          const key = evicted.message.sender.username.toLowerCase();
          if (participants.get(key) === evicted.message) {
            participants.delete(key);
            participantNames.delete(key);
            if (changedParticipants && participantListeners.has(key)) changedParticipants.add(key);
          }
          if (touchedUsers && histories.has(evicted.message.sender.id)) touchedUsers.add(evicted.message.sender.id);
        }
      }
      items = overflow >= items.length ? additions.slice(-cap) : items.slice(overflow).concat(additions);
    } else {
      items = items.concat(additions);
    }

    notifyMessages(addedMessages);
    if (changedParticipants) {
      for (const username of changedParticipants) {
        participantListeners.get(username)?.forEach((listener) => listener());
      }
    }
    if (touchedUsers) {
      for (const userId of touchedUsers) updateHistory(userId);
    }
    listeners.forEach((listener) => listener());
  };

  return {
    getItems: (): ChatFeedItem[] => items,
    // HTTP confirmation can precede both the server event and publication of the affected row.
    applyLocalModeration: (message: ChatMessage, state: ChatModerationState | null): void => {
      publish(
        state === 'deleted' ? setMessageDeletion(items, message.id) : setUserModeration(items, message.sender, state),
      );
      messageModerationListeners.forEach((listener) => listener(message, state, 'local'));
    },
    // History invalidates pending actions without publishing a new entry in the live moderation log.
    recordHistoryDeletions: (messages: ChatMessage[]): void => {
      for (const message of messages) {
        if (message.moderationState === 'deleted')
          messageModerationListeners.forEach((listener) => listener(message, 'deleted', 'history'));
      }
    },
    subscribeMessageModeration: (listener: MessageModerationListener): (() => void) => {
      messageModerationListeners.add(listener);
      return () => messageModerationListeners.delete(listener);
    },
    recordModeration: (action: ChatModerationAction): void => {
      moderationListeners.forEach((listener) => listener(action));
    },
    subscribeModeration: (listener: (action: ChatModerationAction) => void): (() => void) => {
      moderationListeners.add(listener);
      return (): void => {
        moderationListeners.delete(listener);
      };
    },
    subscribeMessages: (listener: MessageListener): (() => void) => {
      if (!messageListeners.size)
        messageReferences = new Map(
          items.flatMap((item) => (item.kind === 'message' ? [[item.id, item.message] as const] : [])),
        );
      messageListeners.add(listener);
      listener([...messageReferences.values()]);
      return (): void => {
        messageListeners.delete(listener);
        if (!messageListeners.size) {
          messageReferences.clear();
          pendingReplacements.clear();
        }
      };
    },
    getFirstLiveMessageId: (): string | null => firstLiveMessageId,
    getParticipant: (username: string): KickChatSender | undefined => participants.get(username.toLowerCase())?.sender,
    getParticipantName: (username: string) => participantNames.get(username.toLowerCase()),
    getUserMessages: (userId: number): UserCardMessage[] => {
      if (!histories.has(userId)) {
        histories.set(userId, { messages: [], items: [], listeners: new Set() });
        updateHistory(userId);
      }
      return histories.get(userId)?.messages ?? [];
    },
    subscribeUserMessages: (userId: number, listener: Listener): (() => void) => {
      const history = histories.get(userId);
      if (!history) return () => undefined;
      history.listeners.add(listener);
      return () => {
        history.listeners.delete(listener);
        queueMicrotask(() => {
          if (!history.listeners.size && histories.get(userId) === history) histories.delete(userId);
        });
      };
    },
    subscribe: (listener: Listener): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    subscribeParticipant: (username: string, listener: Listener): (() => void) => {
      const key = username.toLowerCase();
      const subscribers = participantListeners.get(key) ?? new Set<Listener>();
      subscribers.add(listener);
      participantListeners.set(key, subscribers);
      return () => {
        subscribers.delete(listener);
        if (!subscribers.size) participantListeners.delete(key);
      };
    },
    appendMessages,
    update: (update: FeedUpdate): void => publish(update(items)),
    markLive: (messageId: string, replacesId?: string): void => {
      if (!firstLiveMessageId || (replacesId && firstLiveMessageId === replacesId)) firstLiveMessageId = messageId;
      if (messageListeners.size && replacesId && replacesId !== messageId) {
        pendingReplacements.set(messageId, replacesId);
        // A confirmation can fall out of a mixed batch before the batch is published.
        if (pendingReplacements.size > maximumFeedItems)
          pendingReplacements.delete(pendingReplacements.keys().next().value!);
      }
    },
    replaceMessages: (messages: ChatMessage[]): void => {
      const previous = new Map(items.map((item) => [item.id, item]));
      const next: ChatFeedItem[] = messages.map((message) => {
        const existing = previous.get(message.id);
        return existing?.kind === 'message' && existing.message === message
          ? existing
          : { kind: 'message', id: message.id, message };
      });
      if (next.length === items.length && next.every((item, index) => item === items[index])) return;
      publish(next);
    },
  };
}

export type ChatTimeline = ReturnType<typeof createChatTimeline>;
