import type { KickChatBadge, KickChatBadgeImage } from '~/types/chat';
import type { SubscriberBadge } from '~/types/badges';

const badgeAliases: Record<string, string> = {
  channelsubscriber: 'subscriber',
  globalmoderator: 'moderator',
  giftedsubscriber: 'subgifter',
  giftedsubscriptions: 'subgifter',
  partner: 'verified',
  subscriptiongifter: 'subgifter',
};

export function normalizeBadgeKey(value: string): string {
  const key = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/gu, '');
  return badgeAliases[key] ?? key;
}

export function getBadgeKeyFromPath(path: string): string {
  const fileName = path.split('/').at(-1) ?? '';
  const badgeName = fileName.replace(/Badge\.tsx$/u, '').replace(/^Default/u, '');
  return normalizeBadgeKey(badgeName);
}

export function getBadgeLookupKeys(badge: KickChatBadge): string[] {
  return [...new Set([normalizeBadgeKey(badge.type), normalizeBadgeKey(badge.text)].filter(Boolean))];
}

export function getImageBadgeKeys(badges: KickChatBadgeImage[]): Set<string> {
  return new Set(badges.flatMap((badge) => [normalizeBadgeKey(badge.badge_type), normalizeBadgeKey(badge.name)]));
}

export function getDisplayedImageBadges(badges: KickChatBadgeImage[], showAll: boolean): KickChatBadgeImage[] {
  return showAll ? badges : badges.filter((badge) => badge.selected !== false);
}

export function getBadgeImageUrl(value: string): string {
  if (value.startsWith('//')) return `https:${value}`;
  if (value.startsWith('/')) return `https://kick.com${value}`;
  return value;
}

export function isSubscriberLevelBadge(badge: KickChatBadgeImage): boolean {
  return (
    normalizeBadgeKey(badge.name) === 'level' &&
    getBadgeLookupKeys({
      type: badge.badge_type,
      text: badge.name,
    }).includes('subscriber')
  );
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
