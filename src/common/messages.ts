import type { ChatEvent, ChatFeedItem } from '~/types/events';
import type { TimestampFormat } from '~/store/timestamps';

type ModerationEventValue = Extract<ChatEvent, { kind: 'ban' | 'unban' | 'timeout' | 'untimeout' | 'clear-prevented' }>;

function getChatItemKey(item: ChatFeedItem): string {
  return `${item.kind}-${item.id}`;
}

export function retainChatItems(items: ChatFeedItem[], limit: number): ChatFeedItem[] {
  const safeLimit = Math.max(1, Math.floor(limit));
  return items.length <= safeLimit ? items : items.slice(-safeLimit);
}

export function isChatAtBottom(scroller: HTMLElement, threshold = 32): boolean {
  const remaining = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
  return remaining <= threshold;
}

export function getVisibleChatItems(items: ChatFeedItem[], pausedItems: ChatFeedItem[] | null): ChatFeedItem[] {
  if (!pausedItems) return items;

  const lastPausedItem = pausedItems.at(-1);
  if (!lastPausedItem) return [];

  const lastPausedKey = getChatItemKey(lastPausedItem);
  const lastPausedIndex = items.findIndex((item) => getChatItemKey(item) === lastPausedKey);
  if (lastPausedIndex >= 0) return items.slice(0, lastPausedIndex + 1);

  return pausedItems;
}

export function preservePausedChatItems(items: ChatFeedItem[], pausedItems: ChatFeedItem[] | null): ChatFeedItem[] {
  if (!pausedItems) return items;

  const currentKeys = new Set(items.map(getChatItemKey));
  const preservedItems = pausedItems.filter((item) => !currentKeys.has(getChatItemKey(item)));
  return [...preservedItems, ...items];
}

export function getPendingChatCount(items: ChatFeedItem[], visibleItems: ChatFeedItem[]): number {
  const visibleIds = new Set(visibleItems.map(getChatItemKey));
  return items.filter((item) => !visibleIds.has(getChatItemKey(item))).length;
}

export function getCatchUpScrollTop(start: number, target: number, elapsed: number, duration: number): number {
  if (duration <= 0) return target;

  const progress = Math.min(1, Math.max(0, elapsed / duration));
  return start + (target - start) * progress;
}

export function formatModerationDuration(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))} seconds`;
  if (seconds < 3_600) return `${Math.round(seconds / 60)} minutes`;
  if (seconds < 86_400) return `${Math.round(seconds / 3_600)} hours`;
  return `${Math.round(seconds / 86_400)} days`;
}

export function formatModerationEvent(event: ModerationEventValue): string {
  if (event.kind === 'clear-prevented') return 'Clear Chat Prevented By ZenX.';
  if (event.kind === 'ban') return `${event.moderator} banned ${event.username}.`;
  if (event.kind === 'unban') return `${event.moderator} unbanned ${event.username}.`;
  if (event.kind === 'untimeout') return `${event.moderator} removed ${event.username}'s timeout.`;
  return `${event.moderator} timed out ${event.username} for ${formatModerationDuration(event.duration)}.`;
}

export function formatChatTimestamp(value: string, format: TimestampFormat, replayStartedAt?: number): string {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return '';

  if (replayStartedAt !== undefined) {
    const elapsed = Math.max(0, Math.floor((timestamp - replayStartedAt) / 1_000));
    const hours = Math.floor(elapsed / 3_600);
    const minutes = Math.floor((elapsed % 3_600) / 60);
    const seconds = elapsed % 60;
    const clock = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    return hours ? `${hours}:${clock}` : clock;
  }

  const hour12 = format === 'system' ? undefined : format === '12-hour';
  return new Date(timestamp).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
    hour12,
  });
}
