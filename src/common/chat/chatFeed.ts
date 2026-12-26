import type { ChatEvent, ChatFeedItem } from '~/types/events';
import type { ChatAutoModeration, ChatMessage, ChatModerationState, KickChatSender } from '~/types/chat';
import type { ModerationHideRecord } from '~/db/moderation';
import { mergeAutoModeration } from '~/common/chat/moderation';

export function retainChatItems(items: ChatFeedItem[], limit: number): ChatFeedItem[] {
  const safeLimit = Math.max(1, Math.floor(limit));
  return items.length <= safeLimit ? items : items.slice(-safeLimit);
}

const maximumFeedItems = 1_000;

const moderationEventKinds = new Set(['ban', 'timeout', 'unban', 'untimeout']);

function mapFeedItems(items: ChatFeedItem[], update: (item: ChatFeedItem) => ChatFeedItem): ChatFeedItem[] {
  let changed = false;
  const next = items.map((item) => {
    const updated = update(item);
    if (updated !== item) changed = true;
    return updated;
  });
  return changed ? next : items;
}

function applyMessageDeletion(
  item: Extract<ChatFeedItem, { kind: 'message' }>,
  autoModeration?: ChatAutoModeration,
): Extract<ChatFeedItem, { kind: 'message' }> {
  const mergedAutoModeration = mergeAutoModeration(item.message.autoModeration, autoModeration);
  if (item.message.moderationState === 'deleted' && mergedAutoModeration === item.message.autoModeration) {
    return item;
  }
  return {
    ...item,
    message: {
      ...item.message,
      moderationState: 'deleted',
      ...(mergedAutoModeration ? { autoModeration: mergedAutoModeration } : {}),
    },
  };
}

export function mergeChatHistory(messages: ChatMessage[], liveItems: ChatFeedItem[]): ChatFeedItem[] {
  const deletions = new Map(
    messages.filter((message) => message.moderationState === 'deleted').map((message) => [message.id, message]),
  );
  const currentItems = mapFeedItems(liveItems, (item) => {
    if (item.kind !== 'message') return item;
    const deleted = deletions.get(item.id);
    return deleted ? applyMessageDeletion(item, deleted.autoModeration) : item;
  });
  const known = new Set(liveItems.filter((item) => item.kind === 'message').map((item) => item.id));
  const missing = messages
    .filter((message) => {
      if (known.has(message.id)) return false;
      known.add(message.id);
      return true;
    })
    .sort((first, second) => Date.parse(first.createdAt) - Date.parse(second.createdAt));
  if (!missing.length) return currentItems;
  const merged: ChatFeedItem[] = [];
  let index = 0;
  for (const item of currentItems) {
    if (item.kind === 'message') {
      while (index < missing.length && Date.parse(missing[index].createdAt) <= Date.parse(item.message.createdAt)) {
        const message = missing[index++];
        merged.push({ kind: 'message', id: message.id, message });
      }
    }
    merged.push(item);
  }
  for (; index < missing.length; index++) {
    const message = missing[index];
    merged.push({ kind: 'message', id: message.id, message });
  }
  return merged.slice(-maximumFeedItems);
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

export function appendChatMessages(items: ChatFeedItem[], messages: ChatMessage[]): ChatFeedItem[] {
  const known = new Set(items.filter((item) => item.kind === 'message').map((item) => item.id));
  const additions: ChatFeedItem[] = [];
  for (const message of messages) {
    if (known.has(message.id)) continue;
    known.add(message.id);
    additions.push({ kind: 'message', id: message.id, message });
  }
  if (!additions.length) return items;
  return [...items, ...additions].slice(-maximumFeedItems);
}

export function replaceChatMessage(items: ChatFeedItem[], replacesId: string, message: ChatMessage): ChatFeedItem[] {
  const hasConfirmed = items.some((item) => item.kind === 'message' && item.id === message.id);
  if (hasConfirmed) {
    const filtered = items.filter(
      (item) => !(item.kind === 'message' && item.id === replacesId && item.message.sender.id === message.sender.id),
    );
    return filtered.length === items.length ? items : filtered;
  }
  let replaced = false;
  const next = items.map((item) => {
    if (
      !replaced &&
      item.kind === 'message' &&
      item.id === replacesId &&
      item.message.sender.id === message.sender.id
    ) {
      replaced = true;
      return { kind: 'message' as const, id: message.id, message };
    }
    return item;
  });
  return replaced ? next : appendChatMessages(items, [message]);
}

function findGiftPair(items: ChatFeedItem[], gift: Extract<ChatEvent, { kind: 'gift' }>): number {
  if (gift.total === null) return -1;
  let match = -1;
  for (const [index, item] of items.entries()) {
    if (item.kind !== 'event' || item.event.kind !== 'gift' || item.id !== item.event.id) continue;
    const previous = item.event;
    if (
      previous.username !== gift.username ||
      previous.count !== gift.count ||
      previous.total !== gift.total ||
      Boolean(previous.recipients.length) === Boolean(gift.recipients.length)
    )
      continue;
    if (match !== -1) return -1;
    match = index;
  }
  return match;
}

export function appendChatEvent(items: ChatFeedItem[], event: ChatEvent): ChatFeedItem[] {
  const duplicate = items.findIndex(
    (item) => item.kind === 'event' && (item.id === event.id || item.event.id === event.id),
  );
  const index = duplicate < 0 && event.kind === 'gift' ? findGiftPair(items, event) : duplicate;
  const existing = items[index];
  if (existing?.kind === 'event') {
    const previous = existing.event;
    if (event.kind !== 'gift' || previous.kind !== 'gift' || previous.username !== event.username) return items;
    // Keep the original row key and remember the paired event ID so either delivery can repeat.
    const id = duplicate < 0 ? event.id : previous.id;
    const recipients = event.recipients.length > previous.recipients.length ? event.recipients : previous.recipients;
    const count = Math.max(previous.count, event.count);
    const total = [previous.total, event.total].find((value) => value !== null && value >= count) ?? null;
    if (
      id === previous.id &&
      recipients === previous.recipients &&
      count === previous.count &&
      total === previous.total
    )
      return items;
    return items.with(index, { ...existing, event: { ...previous, id, recipients, count, total } });
  }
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
  if (update.moderationState === message.moderationState && update.moderationActive === message.moderationActive) {
    return item;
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
  return mapFeedItems(items, (item) => updateMessageState(item, (message) => message.id === messageId, state));
}

export function setMessageDeletion(
  items: ChatFeedItem[],
  messageId: string,
  autoModeration?: ChatAutoModeration,
): ChatFeedItem[] {
  return mapFeedItems(items, (item) => {
    if (item.kind === 'event') return updateMessageState(item, (message) => message.id === messageId, 'deleted');
    return item.message.id === messageId ? applyMessageDeletion(item, autoModeration) : item;
  });
}

export function setUserModeration(
  items: ChatFeedItem[],
  sender: Pick<KickChatSender, 'id' | 'username'>,
  state: ChatModerationState | null,
): ChatFeedItem[] {
  const username = sender.username.toLocaleLowerCase();
  return mapFeedItems(items, (item) =>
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
  return mapFeedItems(items, (item) =>
    updateMessageState(item, (message) => message.sender.username.toLocaleLowerCase() === username, state),
  );
}
