import { formatLocaleNumber } from '~/common/locale';
import type { KickChatSender } from '~/types/chat';
import type { UserCardMessage, UserCardProfile } from '~/types/user';

export function mergeUserCardMessages(...groups: UserCardMessage[][]): UserCardMessage[] {
  const messages = new Map<string, UserCardMessage>();
  for (const group of groups) {
    for (const message of group) {
      const previous = messages.get(message.id);
      messages.set(
        message.id,
        previous?.moderationState === 'deleted' && message.moderationState !== 'deleted'
          ? { ...message, moderationState: 'deleted' }
          : message,
      );
    }
  }
  return [...messages.values()].sort((first, second) => Date.parse(first.createdAt) - Date.parse(second.createdAt));
}

export function hasActiveUserModeration(messages: UserCardMessage[]): boolean {
  return messages.some(
    (message) =>
      message.moderationActive !== false &&
      (message.moderationState === 'banned' || message.moderationState === 'timedout'),
  );
}

const userCardDateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const userCardDateTimeFormat = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
const userCardFullDateTimeFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'medium',
});

function parseUserCardTimestamp(value: string): { date: Date; hasTime: boolean } | null {
  const dateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})$/u);
  if (dateOnly) {
    const date = new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
    return Number.isNaN(date.getTime()) ? null : { date, hasTime: false };
  }
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/u.test(value) ? `${value.replace(' ', 'T')}Z` : value;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : { date, hasTime: true };
}

export function formatUserCardDate(value: string): string {
  const parsed = parseUserCardTimestamp(value);
  return parsed ? userCardDateFormat.format(parsed.date) : '';
}

export function formatUserCardDateTime(value: string): string {
  const parsed = parseUserCardTimestamp(value);
  if (!parsed) return '';
  return parsed.hasTime ? userCardDateTimeFormat.format(parsed.date) : userCardDateFormat.format(parsed.date);
}

export function formatUserCardFullDateTime(value: string): string | undefined {
  const parsed = parseUserCardTimestamp(value);
  if (!parsed) return undefined;
  return parsed.hasTime ? userCardFullDateTimeFormat.format(parsed.date) : userCardDateFormat.format(parsed.date);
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
    return `Subscribed for ${formatLocaleNumber(months)} ${months === 1 ? 'month' : 'months'}`;
  }

  if (!months) return null;
  return `Previously subscribed for ${formatLocaleNumber(months)} ${months === 1 ? 'month' : 'months'}`;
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

interface GiftSubscriptionDialog {
  type: 'gift';
  channelSlug: string;
  channelId: number;
  chatroomId: number;
  gift: {
    quantity: 1;
    tier: 1;
    recipient: {
      id: number;
      username: string;
    };
  };
}

const paymentDialogEvent = 'openPaymentDialog';

function getGiftSubscriptionDialog(
  channelSlug: string,
  channelId: number,
  chatroomId: number,
  recipient: Pick<KickChatSender, 'id' | 'username'>,
): GiftSubscriptionDialog {
  return {
    type: 'gift',
    channelSlug,
    channelId,
    chatroomId,
    gift: {
      quantity: 1,
      tier: 1,
      recipient: {
        id: recipient.id,
        username: recipient.username,
      },
    },
  };
}

export function openGiftSubscriptionDialog(
  channelSlug: string,
  channelId: number,
  chatroomId: number,
  recipient: Pick<KickChatSender, 'id' | 'username'>,
  closeUserCard: () => void,
): void {
  const detail = getGiftSubscriptionDialog(channelSlug, channelId, chatroomId, recipient);
  closeUserCard();
  requestAnimationFrame(() => window.dispatchEvent(new CustomEvent(paymentDialogEvent, { detail })));
}
