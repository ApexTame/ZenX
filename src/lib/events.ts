import type { ChatEvent } from '~/types/events';

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function unwrap(value: unknown): Record<string, unknown> | null {
  const record = asRecord(value);
  return asRecord(record?.data) ?? record;
}

function getString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

function getNumber(record: Record<string, unknown>, key: string): number {
  const value = Number(record[key]);
  return Number.isFinite(value) ? value : 0;
}

function getUsername(value: unknown): string {
  if (typeof value === 'string') return value;
  const record = asRecord(value);
  return record ? getString(record, 'username') : '';
}

function getNestedRecord(record: Record<string, unknown>, key: string): Record<string, unknown> | null {
  return asRecord(record[key]);
}

function getUsernames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map(getUsername).filter(Boolean);
}

function getEventName(name: string): string {
  return name.replace(/^\./u, '').split('\\').at(-1) ?? name;
}

function getEventId(kind: string, record: Record<string, unknown>, username: string): string {
  const id = getString(record, 'id') || getString(record, 'gift_transaction_id');
  return id ? `${kind}-${id}` : `${kind}-${username}-${JSON.stringify(record)}`;
}

export function parseChatEvent(name: string, value: unknown): ChatEvent | null {
  const eventName = getEventName(name);
  const record = unwrap(value);
  if (!record) return null;

  if (
    eventName === 'SubscriptionEvent' ||
    eventName === 'ChannelSubscriptionEvent' ||
    eventName === 'ChatMessageSentEvent'
  ) {
    const message = getNestedRecord(record, 'message');
    const username =
      getUsername(record.username) ||
      getUsername(record.subscriber) ||
      getUsername(record.user) ||
      getUsername(message?.username);
    if (!username) return null;
    const months = Math.max(
      1,
      getNumber(record, 'months') ||
        getNumber(record, 'months_subscribed') ||
        (message ? getNumber(message, 'months_subscribed') : 0) ||
        1,
    );
    const optionalMessage = message ? getString(message, 'optional_message') : getString(record, 'optional_message');
    return { kind: 'sub', id: getEventId('sub', record, username), username, months, message: optionalMessage };
  }

  if (
    eventName === 'GiftedSubscriptionsEvent' ||
    eventName === 'LuckyUsersWhoGotGiftSubscriptionsEvent' ||
    eventName === 'channel.subscription.gifts'
  ) {
    const username = getUsername(record.gifter_username) || getUsername(record.gifter);
    const recipients = getUsernames(record.gifted_usernames).concat(
      getUsernames(record.usernames),
      getUsernames(record.giftees),
    );
    const count = Math.max(1, getNumber(record, 'gifted_total') || getNumber(record, 'amount') || recipients.length);
    const total = Math.max(count, getNumber(record, 'gifter_total') || count);
    if (!username) return null;
    return { kind: 'gift', id: getEventId('gift', record, username), username, count, total, recipients };
  }

  if (eventName === 'StreamHostEvent' || eventName === 'StreamHostedEvent') {
    const message = getNestedRecord(record, 'message');
    const username = getUsername(record.host_username) || getUsername(record.user);
    const viewers =
      getNumber(record, 'number_viewers') ||
      getNumber(record, 'numberOfViewers') ||
      (message ? getNumber(message, 'numberOfViewers') : 0);
    if (!username) return null;
    return { kind: 'host', id: getEventId('host', record, username), username, viewers };
  }

  if (eventName === 'UserBannedEvent') {
    const username = getUsername(record.user);
    if (!username) return null;
    const moderator = getUsername(record.banned_by) || 'A moderator';
    const permanent = record.permanent === true;
    const duration = getNumber(record, 'duration');
    return permanent
      ? { kind: 'ban', id: getEventId('ban', record, username), username, moderator }
      : { kind: 'timeout', id: getEventId('timeout', record, username), username, moderator, duration };
  }

  if (eventName === 'UserUnbannedEvent') {
    const username = getUsername(record.user);
    if (!username) return null;
    const moderator = getUsername(record.unbanned_by) || 'A moderator';
    return record.permanent === true
      ? { kind: 'unban', id: getEventId('unban', record, username), username, moderator }
      : { kind: 'untimeout', id: getEventId('untimeout', record, username), username, moderator };
  }

  if (eventName === 'KicksGifted' || eventName === 'KicksGiftedEvent' || eventName === 'kicks.gifted') {
    const username = getUsername(record.sender) || getUsername(record.gifter);
    const gift = getNestedRecord(record, 'gift');
    if (!username) return null;
    return {
      kind: 'kicks',
      id: getEventId('kicks', record, username),
      username,
      giftName: (gift ? getString(gift, 'name') : '') || 'KICKs',
      amount: (gift ? getNumber(gift, 'amount') : 0) || getNumber(record, 'amount'),
      message: getString(record, 'message'),
    };
  }

  if (eventName === 'RewardRedeemedEvent') {
    const username = getUsername(record.username) || getUsername(record.user);
    const title = getString(record, 'reward_title');
    if (!username || !title) return null;
    return {
      kind: 'reward',
      id: getEventId('reward', record, username),
      username,
      title,
      input: getString(record, 'user_input'),
      color: getString(record, 'reward_background_color') || '#53fc18',
    };
  }

  return null;
}

export function getDeletedMessageId(name: string, value: unknown): string | null {
  if (getEventName(name) !== 'MessageDeletedEvent') return null;
  const record = unwrap(value);
  if (!record) return null;
  const message = asRecord(record.message);
  return (message ? getString(message, 'id') : '') || getString(record, 'id') || null;
}

export function isChatCleared(name: string): boolean {
  return getEventName(name) === 'ChatroomClearEvent';
}
