import type { KickChatBadge, KickChatBadgeImage, KickChatSender } from '~/types/chat';
import type { SubscriberBadge } from '~/types/channel';

const badgeAliases: Record<string, string> = {
  channelsubscriber: 'subscriber',
  globalmoderator: 'moderator',
  giftedsubscriber: 'subgifter',
  giftedsubscriptions: 'subgifter',
  kickstaff: 'staff',
  partner: 'verified',
  subscriptiongifter: 'subgifter',
};

const badgeOrder = [
  'trainwreckstv',
  'staff',
  'bot',
  'broadcaster',
  'moderator',
  'vip',
  'og',
  'subscriber',
  'founder',
  'subgifter',
  'sidekick',
  'verified',
];

function normalizeBadgeKey(value: string): string {
  const key = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/gu, '');
  return badgeAliases[key] ?? key;
}

function normalizeCount(value: unknown): number | null {
  const count = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(count) && count >= 0 ? Math.trunc(count) : null;
}

function getTextCount(badge: KickChatBadge): number | null {
  return normalizeCount(badge.count) ?? normalizeCount(badge.text.match(/\d+/u)?.[0]);
}

function getMetadataCount(badge: KickChatBadgeImage): number | null {
  const metadata = badge.metadata;
  if (!metadata) return null;
  for (const key of ['level', 'months', 'count', 'quantity', 'gifted_subscriptions']) {
    const count = normalizeCount(metadata[key]);
    if (count !== null) return count;
  }
  return null;
}

export function getBadgeKeyFromPath(path: string): string {
  const fileName = path.split('/').at(-1) ?? '';
  const badgeName = fileName.replace(/Badge\.tsx$/u, '').replace(/^Default/u, '');
  return normalizeBadgeKey(badgeName);
}

export function getBadgeLookupKeys(badge: KickChatBadge): string[] {
  return [...new Set([normalizeBadgeKey(badge.type), normalizeBadgeKey(badge.text)].filter(Boolean))];
}

export function getBadgeOrder(badge: KickChatBadge): number {
  const keys = getBadgeLookupKeys(badge);
  const order = badgeOrder.findIndex((key) => keys.includes(key));
  return order === -1 ? badgeOrder.length : order;
}

export function getImageBadgeKeys(badges: KickChatBadgeImage[]): Set<string> {
  return new Set(badges.flatMap((badge) => [normalizeBadgeKey(badge.badge_type), normalizeBadgeKey(badge.name)]));
}

export function getSenderBadgeKeys(sender: KickChatSender): Set<string> {
  const textBadgeKeys = sender.identity.badges.flatMap(getBadgeLookupKeys);
  const imageBadgeKeys = (sender.identity.badges_v2 ?? []).flatMap((badge) => [
    normalizeBadgeKey(badge.badge_type),
    normalizeBadgeKey(badge.name),
  ]);
  return new Set([...textBadgeKeys, ...imageBadgeKeys].filter(Boolean));
}

export function getDisplayedImageBadges(badges: KickChatBadgeImage[], showAll: boolean): KickChatBadgeImage[] {
  return showAll ? badges : badges.filter((badge) => badge.selected !== false);
}

export function getTextBadgeTooltip(badge: KickChatBadge): string {
  const keys = getBadgeLookupKeys(badge);
  const count = getTextCount(badge);
  if (keys.includes('subgifter') && count !== null) return `Sub Gifter - ${count}`;
  if (keys.includes('subscriber') && count !== null) {
    return `Subscriber - ${count} ${count === 1 ? 'month' : 'months'}`;
  }
  return badge.text;
}

export function getImageBadgeTooltip(badge: KickChatBadgeImage, fallbackCount: number | null = null): string {
  const count = getMetadataCount(badge) ?? fallbackCount;
  if (isSubscriberLevelBadge(badge) && count !== null) return `Level - ${count}`;
  return badge.name;
}

export function getSubscriberMonths(badges: KickChatBadge[]): number | null {
  const badge = badges.find((candidate) => getBadgeLookupKeys(candidate).includes('subscriber'));
  return badge ? getTextCount(badge) : null;
}

export function getLevelBadgeCount(badges: KickChatBadge[]): number | null {
  const levelBadge = badges.find((badge) => getBadgeLookupKeys(badge).includes('level'));
  return levelBadge ? getTextCount(levelBadge) : getSubscriberMonths(badges);
}

export function getBadgeImageUrl(value: string): string {
  if (value.startsWith('//')) return `https:${value}`;
  if (value.startsWith('/')) return `https://kick.com${value}`;
  return value;
}

export function isSubscriberLevelBadge(badge: KickChatBadgeImage): boolean {
  return normalizeBadgeKey(badge.name) === 'level';
}

export function getSubscriberBadgeImage(badges: SubscriberBadge[], badge: KickChatBadge): string | null {
  if (!getBadgeLookupKeys(badge).includes('subscriber') || !badges.length) return null;

  const explicitMonths = typeof badge.count === 'number' && Number.isFinite(badge.count) ? badge.count : null;
  const textMonths = Number(badge.text.match(/\d+/u)?.[0]);
  const months = Math.max(0, Math.trunc(explicitMonths ?? (Number.isFinite(textMonths) ? textMonths : 0)));
  const matchingBadge = badges.reduce<SubscriberBadge | null>(
    (match, candidate) =>
      candidate.months <= months && (!match || candidate.months > match.months) ? candidate : match,
    null,
  );

  return (matchingBadge ?? badges[0])?.imageUrl ?? null;
}
