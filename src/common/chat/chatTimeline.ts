import type { ChatMessage, KickChatSender } from '~/types/chat';
import type { ChatFeedItem, ChatModerationAction } from '~/types/events';
import type { UserCardMessage } from '~/types/user';

type Listener = () => void;
type FeedUpdate = (items: ChatFeedItem[]) => ChatFeedItem[];

/** A session's feed and participant index. React subscribes where the data is used. */
export function createChatTimeline() {
  let items: ChatFeedItem[] = [];
  let firstLiveMessageId: string | null = null;
  let participants = new Map<string, KickChatSender>();
  let participantNames = new Map<string, { username: string; color: string }>();
  const listeners = new Set<Listener>();
  const moderationListeners = new Set<(action: ChatModerationAction) => void>();
  const messageListeners = new Set<(messages: ChatMessage[]) => void>();
  let messageReferences = new Map<string, ChatMessage>();
  const participantListeners = new Map<string, Set<Listener>>();
  const histories = new Map<number, { messages: UserCardMessage[]; items: ChatMessage[]; listeners: Set<Listener> }>();

  const updateHistory = (userId: number): void => {
    const history = histories.get(userId);
    if (!history) return;
    let live = false;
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
    const nextParticipants = new Map<string, KickChatSender>();
    const nextReferences = messageListeners.size ? new Map<string, ChatMessage>() : messageReferences;
    const changedMessages: ChatMessage[] = [];
    for (const item of items) {
      if (item.kind !== 'message') continue;
      nextParticipants.set(item.message.sender.username.toLocaleLowerCase(), item.message.sender);
      if (messageListeners.size) {
        nextReferences.set(item.id, item.message);
        if (messageReferences.get(item.id) !== item.message) changedMessages.push(item.message);
      }
    }
    messageReferences = nextReferences;
    if (changedMessages.length) messageListeners.forEach((listener) => listener(changedMessages));
    participants = nextParticipants;
    const previousNames = participantNames;
    participantNames = new Map();
    for (const [key, sender] of participants) {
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

  return {
    getItems: (): ChatFeedItem[] => items,
    recordModeration: (action: ChatModerationAction): void => {
      moderationListeners.forEach((listener) => listener(action));
    },
    subscribeModeration: (listener: (action: ChatModerationAction) => void): (() => void) => {
      moderationListeners.add(listener);
      return (): void => {
        moderationListeners.delete(listener);
      };
    },
    subscribeMessages: (listener: (messages: ChatMessage[]) => void): (() => void) => {
      if (!messageListeners.size)
        messageReferences = new Map(
          items.flatMap((item) => (item.kind === 'message' ? [[item.id, item.message] as const] : [])),
        );
      messageListeners.add(listener);
      listener([...messageReferences.values()]);
      return (): void => {
        messageListeners.delete(listener);
        if (!messageListeners.size) messageReferences.clear();
      };
    },
    getFirstLiveMessageId: (): string | null => firstLiveMessageId,
    getParticipant: (username: string): KickChatSender | undefined => participants.get(username.toLocaleLowerCase()),
    getParticipantName: (username: string) => participantNames.get(username.toLocaleLowerCase()),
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
      const key = username.toLocaleLowerCase();
      const subscribers = participantListeners.get(key) ?? new Set<Listener>();
      subscribers.add(listener);
      participantListeners.set(key, subscribers);
      return () => {
        subscribers.delete(listener);
        if (!subscribers.size) participantListeners.delete(key);
      };
    },
    update: (update: FeedUpdate): void => publish(update(items)),
    markLive: (messageId: string): void => {
      firstLiveMessageId ??= messageId;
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
