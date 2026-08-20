import type { UserCardMessage, UserCardProfile } from '~/types/userCard';

export function mergeUserCardMessages(...groups: UserCardMessage[][]): UserCardMessage[] {
  const messages = new Map<string, UserCardMessage>();
  groups.flat().forEach((message) => messages.set(message.id, message));
  return [...messages.values()].sort((first, second) => Date.parse(first.createdAt) - Date.parse(second.createdAt));
}

export function hasActiveUserModeration(messages: UserCardMessage[]): boolean {
  return messages.some(
    (message) =>
      message.moderationActive !== false &&
      (message.moderationState === 'banned' || message.moderationState === 'timedout'),
  );
}

export function formatUserCardDate(value: string): string {
  const dateParts = value.match(/^(\d{4})-(\d{2})-(\d{2})$/u);
  const date = dateParts
    ? new Date(Number(dateParts[1]), Number(dateParts[2]) - 1, Number(dateParts[3]))
    : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
}

export function getSubscriptionText(profile: UserCardProfile): string | null {
  const months = profile.monthsSubscribed && profile.monthsSubscribed > 0 ? profile.monthsSubscribed : null;
  const active = profile.isSubscribed === true || (profile.isSubscribed === null && Boolean(profile.subscribedAt));

  if (active && profile.subscribedAt) {
    const date = formatUserCardDate(profile.subscribedAt);
    if (date) return `Subscribed since ${date}`;
  }

  if (active) {
    if (!months) return 'Subscribed';
    return `Subscribed for ${months} ${months === 1 ? 'month' : 'months'}`;
  }

  if (!months) return null;
  return `Previously subscribed for ${months} ${months === 1 ? 'month' : 'months'}`;
}

export function getUserCardDateKey(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function shouldPrefetchOlderMessages(
  scrollTop: number,
  viewportHeight: number,
  hasMore: boolean,
  loading: boolean,
): boolean {
  const prefetchDistance = Math.max(96, viewportHeight * 0.75);
  return scrollTop <= prefetchDistance && hasMore && !loading;
}

export function getAnchoredScrollTop(scrollTop: number, previousOffset: number, nextOffset: number): number {
  return scrollTop + nextOffset - previousOffset;
}
