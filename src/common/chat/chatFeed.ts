import type { ChatEvent, ChatFeedItem } from '~/types/events';
import type { ChatAutoModeration, ChatMessage, ChatModerationState, KickChatSender } from '~/types/chat';
import type { ModerationHideRecord } from '~/db/moderation';

export function retainChatItems(items: ChatFeedItem[], limit: number): ChatFeedItem[] {
  const safeLimit = Math.max(1, Math.floor(limit));
  return items.length <= safeLimit ? items : items.slice(-safeLimit);
}

const maximumFeedItems = 1_000;

const moderationEventKinds = new Set(['ban', 'timeout', 'unban', 'untimeout']);

function getFeedItemKey(item: ChatFeedItem): string {
  return `${item.kind}-${item.id}`;
}

export function createChatFeed(messages: ChatMessage[]): ChatFeedItem[] {
  return messages.map((message) => ({ kind: 'message', id: message.id, message }));
}

export function mergeChatHistory(messages: ChatMessage[], liveItems: ChatFeedItem[]): ChatFeedItem[] {
  const historyItems = createChatFeed(
    [...messages].sort((first, second) => Date.parse(first.createdAt) - Date.parse(second.createdAt)),
  );
  const historyKeys = new Set(historyItems.map(getFeedItemKey));
  const uniqueLiveItems = liveItems.filter((item) => !historyKeys.has(getFeedItemKey(item)));

  return [...historyItems, ...uniqueLiveItems].slice(-maximumFeedItems);
}

export function filterModeratedMessages(messages: ChatMessage[], records: ModerationHideRecord[]): ChatMessage[] {
  const messageIds = new Set(records.filter((record) => record.kind === 'message').map((record) => record.target));
  const userCutoffs = new Map(
    records
      .filter((record) => record.kind === 'user' && record.performedAt !== null)
      .map((record) => [record.target, record.performedAt ?? 0]),
  );
  return messages.filter((message) => {
    const cutoff = userCutoffs.get(message.sender.username.toLocaleLowerCase());
    return !messageIds.has(message.id) && (cutoff === undefined || Date.parse(message.createdAt) > cutoff);
  });
}

export function appendChatMessage(items: ChatFeedItem[], message: ChatMessage): ChatFeedItem[] {
  if (items.some((item) => item.kind === 'message' && item.id === message.id)) return items;
  const item: ChatFeedItem = { kind: 'message', id: message.id, message };
  return [...items, item].slice(-maximumFeedItems);
}

export function appendChatEvent(items: ChatFeedItem[], event: ChatEvent): ChatFeedItem[] {
  if (items.some((item) => item.kind === 'event' && item.id === event.id)) return items;
  const item: ChatFeedItem = { kind: 'event', id: event.id, event };
  return [...items, item].slice(-maximumFeedItems);
}

export function getVisibleChatFeed(items: ChatFeedItem[], showModerationEvents: boolean): ChatFeedItem[] {
  if (showModerationEvents) return items;
  return items.filter((item) => item.kind !== 'event' || !moderationEventKinds.has(item.event.kind));
}

type ModerationTarget = Pick<ChatMessage, 'id' | 'moderationState' | 'moderationActive'> & {
  sender: Pick<KickChatSender, 'id' | 'username'>;
};

function updateMessageState(
  item: ChatFeedItem,
  matches: (message: ModerationTarget) => boolean,
  state: ChatModerationState | null,
): ChatFeedItem {
  const message: ModerationTarget | null =
    item.kind === 'message'
      ? item.message
      : item.event.kind === 'kicks'
        ? {
            id: item.event.messageId ?? item.event.id,
            sender: { id: item.event.sender?.id ?? 0, username: item.event.username },
            moderationState: item.event.moderationState,
            moderationActive: item.event.moderationActive,
          }
        : null;
  if (!message || !matches(message)) return item;
  if (message.moderationState === 'deleted' && state !== 'deleted') return item;

  const update = { moderationState: message.moderationState, moderationActive: message.moderationActive };
  if (state) {
    update.moderationState = state;
    if (state !== 'deleted') update.moderationActive = true;
  } else if (message.moderationState && message.moderationState !== 'deleted') {
    update.moderationActive = false;
  }
  if (item.kind === 'message') return { ...item, message: { ...item.message, ...update } };
  if (item.event.kind === 'kicks') return { ...item, event: { ...item.event, ...update } };
  return item;
}

export function setMessageModeration(
  items: ChatFeedItem[],
  messageId: string,
  state: ChatModerationState,
): ChatFeedItem[] {
  return items.map((item) => updateMessageState(item, (message) => message.id === messageId, state));
}

export function setMessageDeletion(
  items: ChatFeedItem[],
  messageId: string,
  autoModeration?: ChatAutoModeration,
): ChatFeedItem[] {
  return items.map((item) => {
    if (item.kind === 'event') return updateMessageState(item, (message) => message.id === messageId, 'deleted');
    if (item.message.id !== messageId) return item;
    return {
      ...item,
      message: {
        ...item.message,
        moderationState: 'deleted',
        ...(autoModeration ? { autoModeration } : {}),
      },
    };
  });
}

export function setUserModeration(
  items: ChatFeedItem[],
  sender: Pick<KickChatSender, 'id' | 'username'>,
  state: ChatModerationState | null,
): ChatFeedItem[] {
  const username = sender.username.toLocaleLowerCase();
  return items.map((item) =>
    updateMessageState(
      item,
      (message) => message.sender.id === sender.id || message.sender.username.toLocaleLowerCase() === username,
      state,
    ),
  );
}

export function applyModerationEvent(items: ChatFeedItem[], event: ChatEvent): ChatFeedItem[] {
  if (event.kind !== 'ban' && event.kind !== 'timeout' && event.kind !== 'unban' && event.kind !== 'untimeout') {
    return items;
  }
  const state = event.kind === 'ban' ? 'banned' : event.kind === 'timeout' ? 'timedout' : null;
  const username = event.username.toLocaleLowerCase();
  return items.map((item) =>
    updateMessageState(item, (message) => message.sender.username.toLocaleLowerCase() === username, state),
  );
}
