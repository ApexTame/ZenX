import type { KickChatSender } from '~/types/chat';
import type { ChatEvent } from '~/types/events';
import { asRecord } from '~/common/objects';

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

function getRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'string') return asRecord(value);
  try {
    return asRecord(JSON.parse(value));
  } catch {
    return null;
  }
}

function unwrap(value: unknown): Record<string, unknown> | null {
  const record = asRecord(value);
  if (!record) return null;
  return getRecord(record.data) ?? record;
}

function getUsernames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map(getUsername).filter(Boolean);
}

function getSender(value: unknown): KickChatSender | null {
  const sender = asRecord(value);
  const identity = asRecord(sender?.identity);
  const id = Number(sender?.id);
  const username = sender?.username;
  if (!sender || !Number.isFinite(id) || typeof username !== 'string' || !identity) return null;
  return {
    id,
    username,
    slug: typeof sender.slug === 'string' ? sender.slug : username.toLocaleLowerCase(),
    identity: {
      color: typeof identity.color === 'string' ? identity.color : '#ffffff',
      badges: Array.isArray(identity.badges) ? (identity.badges as KickChatSender['identity']['badges']) : [],
      ...(Array.isArray(identity.badges_v2)
        ? { badges_v2: identity.badges_v2 as KickChatSender['identity']['badges_v2'] }
        : {}),
    },
  };
}

function getEventName(name: string): string {
  return name.replace(/^\./u, '').split('\\').at(-1) ?? name;
}

function getEventId(kind: string, record: Record<string, unknown>, username: string): string {
  const id = getString(record, 'id') || getString(record, 'gift_transaction_id');
  return id ? `${kind}-${id}` : `${kind}-${username}-${JSON.stringify(record)}`;
}

type EventParser = (record: Record<string, unknown>) => ChatEvent | null;

function parseCelebration(record: Record<string, unknown>): ChatEvent | null {
  const message = getNestedRecord(record, 'data') ?? record;
  const metadata = getRecord(message.metadata);
  const celebration = getRecord(metadata?.celebration);
  if (getString(message, 'type') !== 'celebration' || celebration?.type !== 'subscription_renewed') return null;

  const sender = getSender(message.sender);
  const username = sender?.username ?? '';
  const months = celebration ? getNumber(celebration, 'total_months') || getNumber(celebration, 'totalMonths') : 0;
  if (!sender || !username || !months) return null;

  return {
    kind: 'celebration',
    id: getString(message, 'id') || getEventId('celebration', message, username),
    username,
    months,
    message: getString(message, 'content'),
    sender,
  };
}

function parseSubscription(record: Record<string, unknown>): ChatEvent | null {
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
  return { kind: 'sub', id: getEventId('sub', record, username), username, months };
}

function parseGiftedSubscriptions(record: Record<string, unknown>): ChatEvent | null {
  const username =
    getUsername(record.gifter_username) ||
    getUsername(record.gifterUsername) ||
    getUsername(record.gifter) ||
    getUsername(record.sender);
  if (!username) return null;

  const recipients = getUsernames(record.gifted_usernames).concat(
    getUsernames(record.giftedUsers),
    getUsernames(record.gifted_users),
    getUsernames(record.usernames),
    getUsernames(record.giftees),
    getUsernames(record.recipients),
  );
  const count = Math.max(
    1,
    getNumber(record, 'gifted_total') ||
      getNumber(record, 'giftedTotal') ||
      getNumber(record, 'subscriptions_count') ||
      getNumber(record, 'amount') ||
      getNumber(record, 'count') ||
      recipients.length,
  );
  const total = Math.max(
    count,
    getNumber(record, 'gifter_total') || getNumber(record, 'gifterTotal') || getNumber(record, 'total') || count,
  );

  return { kind: 'gift', id: getEventId('gift', record, username), username, count, total, recipients };
}

function parseRaid(record: Record<string, unknown>): ChatEvent | null {
  const message = getNestedRecord(record, 'message');
  const username = getUsername(record.host_username) || getUsername(record.user);
  if (!username) return null;

  const viewers =
    getNumber(record, 'number_viewers') ||
    getNumber(record, 'numberOfViewers') ||
    (message ? getNumber(message, 'numberOfViewers') : 0);
  return { kind: 'raid', id: getEventId('raid', record, username), username, viewers };
}

function parseBan(record: Record<string, unknown>): ChatEvent | null {
  const username = getUsername(record.user);
  if (!username) return null;

  const moderator = getUsername(record.banned_by) || 'A moderator';
  if (record.permanent === true) {
    return { kind: 'ban', id: getEventId('ban', record, username), username, moderator };
  }

  return {
    kind: 'timeout',
    id: getEventId('timeout', record, username),
    username,
    moderator,
    duration: getNumber(record, 'duration') * 60,
  };
}

function parseUnban(record: Record<string, unknown>): ChatEvent | null {
  const username = getUsername(record.user);
  if (!username) return null;

  const moderator = getUsername(record.unbanned_by) || 'A moderator';
  return record.permanent === true
    ? { kind: 'unban', id: getEventId('unban', record, username), username, moderator }
    : { kind: 'untimeout', id: getEventId('untimeout', record, username), username, moderator };
}

function parseKicksGift(record: Record<string, unknown>): ChatEvent | null {
  const sender = getNestedRecord(record, 'sender');
  const gift = getNestedRecord(record, 'gift');
  const username = sender ? getString(sender, 'username') : '';
  const giftId = gift ? getString(gift, 'gift_id') : '';
  const giftName = gift ? getString(gift, 'name') : '';
  const giftType = gift ? getString(gift, 'type') : '';
  const tier = gift ? getString(gift, 'tier') : '';
  if (!sender || !gift || !username || !giftId || !giftName || !giftType || !tier) return null;
  const chatSender = getSender(sender);
  const createdAt = getString(record, 'created_at');
  const messageId = getString(record, 'message_id');

  return {
    kind: 'kicks',
    id: getEventId('kicks', record, username),
    createdAt: Number.isFinite(Date.parse(createdAt)) ? createdAt : new Date().toISOString(),
    ...(messageId ? { messageId } : {}),
    username,
    usernameColor: getString(sender, 'username_color') || chatSender?.identity.color || '',
    ...(chatSender ? { sender: chatSender } : {}),
    giftName,
    amount: getNumber(gift, 'amount'),
    message: getString(record, 'message'),
    giftId,
    giftType,
    tier,
    pinnedTimeSeconds: getNumber(gift, 'pinned_time'),
  };
}

function parseReward(record: Record<string, unknown>): ChatEvent | null {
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

const eventParsers: Partial<Record<string, EventParser>> = {
  ChatMessageEvent: parseCelebration,
  SubscriptionEvent: parseSubscription,
  GiftedSubscriptionsEvent: parseGiftedSubscriptions,
  LuckyUsersWhoGotGiftSubscriptionsEvent: parseGiftedSubscriptions,
  'channel.subscription.gifts': parseGiftedSubscriptions,
  StreamHostEvent: parseRaid,
  UserBannedEvent: parseBan,
  UserUnbannedEvent: parseUnban,
  KicksGifted: parseKicksGift,
  KicksGiftedEvent: parseKicksGift,
  'kicks.gifted': parseKicksGift,
  RewardRedeemedEvent: parseReward,
};

export function parseChatEvent(name: string, value: unknown): ChatEvent | null {
  const parser = eventParsers[getEventName(name)];
  const record = unwrap(value);
  return parser && record ? parser(record) : null;
}

export function isChatCleared(name: string): boolean {
  return getEventName(name) === 'ChatroomClearEvent';
}

export function isMessageDeleted(name: string): boolean {
  return getEventName(name) === 'MessageDeletedEvent';
}
