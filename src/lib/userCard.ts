import type { KickChatBadge, KickChatBadgeImage, KickChatSender } from '~/types/chat';
import type { UserCardHistoryPage, UserCardProfile } from '~/types/userCard';
import { waitForKickAuthorization } from '~/lib/kickAuth';
import { asRecord, readPath } from '~/common/objects';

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

export function getGiftSubscriptionDialog(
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
  schedule: (callback: () => void) => void = (callback) => requestAnimationFrame(callback),
): void {
  const detail = getGiftSubscriptionDialog(channelSlug, channelId, chatroomId, recipient);
  closeUserCard();
  schedule(() => window.dispatchEvent(new CustomEvent(paymentDialogEvent, { detail })));
}

function firstString(sources: unknown[], paths: string[]): string | null {
  for (const source of sources) {
    for (const path of paths) {
      const value = readPath(source, path);
      if (typeof value === 'string' && value.trim()) return value;
    }
  }
  return null;
}

function firstNumber(sources: unknown[], paths: string[]): number | null {
  for (const source of sources) {
    for (const path of paths) {
      const value = readPath(source, path);
      if (typeof value === 'number' && Number.isFinite(value)) return value;
      if (typeof value === 'string' && value.trim()) {
        const number = Number(value);
        if (Number.isFinite(number)) return number;
      }
    }
  }
  return null;
}

function firstBoolean(sources: unknown[], paths: string[]): boolean | null {
  for (const source of sources) {
    for (const path of paths) {
      const value = readPath(source, path);
      if (typeof value === 'boolean') return value;
    }
  }
  return null;
}

function firstArray(sources: unknown[], paths: string[]): unknown[] {
  for (const source of sources) {
    for (const path of paths) {
      const value = readPath(source, path);
      if (Array.isArray(value)) return value;
    }
  }
  return [];
}

function getProfileBadges(sources: unknown[]): { badges: KickChatBadge[]; badgesV2: KickChatBadgeImage[] } {
  const values = firstArray(sources, ['identity.badges', 'badges', 'user.identity.badges', 'user.badges']);
  const explicitImages = firstArray(sources, [
    'identity.badges_v2',
    'badges_v2',
    'user.identity.badges_v2',
    'user.badges_v2',
  ]);
  const records = values.map(asRecord).filter((value): value is Record<string, unknown> => value !== null);
  const badges = records.flatMap((badge) => {
    const type = badge.type;
    const text = badge.text ?? badge.name;
    return typeof type === 'string' && typeof text === 'string' ? [{ type, text }] : [];
  });
  const badgesV2 = [...explicitImages, ...values]
    .map(asRecord)
    .filter((value): value is Record<string, unknown> => value !== null)
    .flatMap((badge) => {
      const name = badge.name;
      const badgeType = badge.badge_type;
      const imageUrl = badge.image_url;
      return typeof name === 'string' && typeof badgeType === 'string' && typeof imageUrl === 'string'
        ? [{ name, badge_type: badgeType, image_url: imageUrl, selected: badge.selected === true }]
        : [];
    });
  return { badges, badgesV2 };
}

async function fetchJson(url: string, signal: AbortSignal, authorization?: string): Promise<unknown> {
  try {
    const response = await fetch(url, {
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'X-App-Platform': 'web',
        ...(authorization ? { Authorization: authorization } : {}),
      },
      signal,
    });
    return response.ok ? response.json() : null;
  } catch (error) {
    if (signal.aborted) throw error;
    return null;
  }
}

export async function getChannelUser(
  channelSlug: string,
  username: string,
  signal: AbortSignal,
): Promise<KickChatSender> {
  const authorization = await waitForKickAuthorization(500);
  const response = await fetchJson(
    `https://kick.com/api/v2/channels/${encodeURIComponent(channelSlug)}/users/${encodeURIComponent(username)}`,
    signal,
    authorization ?? undefined,
  );
  const source = asRecord(asRecord(response)?.data) ?? asRecord(response);
  const sources = [source];
  const id = firstNumber(sources, ['id', 'user.id']);
  const resolvedUsername = firstString(sources, ['username', 'user.username']);
  if (!id || !resolvedUsername) throw new Error(`Kick user ${username} was not found.`);

  const badges = getProfileBadges(sources);
  return {
    id,
    username: resolvedUsername,
    slug: firstString(sources, ['slug', 'user.slug']) ?? resolvedUsername.toLocaleLowerCase(),
    identity: {
      color: firstString(sources, ['identity.color', 'username_color', 'color', 'user.username_color']) ?? '#ffffff',
      badges: badges.badges,
      badges_v2: badges.badgesV2,
    },
  };
}

export async function isUserModerationActive(
  channelSlug: string,
  username: string,
  signal: AbortSignal,
): Promise<boolean> {
  const authorization = await waitForKickAuthorization(500);
  const response = await fetchJson(
    `https://kick.com/api/v2/channels/${encodeURIComponent(channelSlug)}/users/${encodeURIComponent(username)}`,
    signal,
    authorization ?? undefined,
  );
  return readUserModerationActive(response);
}

export function readUserModerationActive(response: unknown): boolean {
  const source = asRecord(asRecord(response)?.data) ?? asRecord(response);
  return firstBoolean([source], ['is_banned', 'banned', 'ban.is_banned', 'ban.active']) === true;
}

export async function getUserCardProfile(
  channelSlug: string,
  sender: KickChatSender,
  signal: AbortSignal,
): Promise<UserCardProfile> {
  const username = encodeURIComponent(sender.username);
  const slug = encodeURIComponent(sender.slug || sender.username);
  const requests = await Promise.all([
    fetchJson(`https://kick.com/api/v2/channels/${encodeURIComponent(channelSlug)}/users/${username}`, signal),
    fetchJson(`https://kick.com/api/v2/channels/${slug}`, signal),
    fetchJson(`https://kick.com/api/v1/users/${username}`, signal),
  ]);
  const sources = requests.flatMap((response) => {
    const data = asRecord(response)?.data;
    return data ? [data, response] : [response];
  });
  const badges = getProfileBadges(sources);
  const monthsSubscribed = firstNumber(sources, ['months_subscribed', 'subscription.months', 'subscribed_for']);
  const subscribed = firstBoolean(sources, ['is_subscribed', 'subscribed', 'subscription.is_subscribed']);
  const isLive =
    firstBoolean(sources, ['is_live', 'livestream.is_live', 'livestream.live']) ??
    sources.some((source) => asRecord(readPath(source, 'livestream')) !== null);

  return {
    profileImageUrl: firstString(sources, [
      'profile_pic',
      'profilePic',
      'profile_thumb',
      'user.profile_pic',
      'user.profilePic',
    ]),
    bannerImageUrl: firstString(sources, ['banner_image.url', 'banner_image', 'banner_url', 'user.banner_image.url']),
    accountCreatedAt: firstString(sources, ['created_at', 'user.created_at', 'account_created_at']),
    followedAt: firstString(sources, ['following_since', 'followed_at', 'relationship.followed_at']),
    subscribedAt: firstString(sources, ['subscribed_at', 'subscription.created_at', 'subscription_since']),
    monthsSubscribed,
    isSubscribed: subscribed ?? (monthsSubscribed === null ? null : monthsSubscribed > 0),
    isLive,
    banned: firstBoolean(sources, ['is_banned', 'banned', 'ban.active']) === true,
    badges: badges.badges,
    badgesV2: badges.badgesV2,
  };
}

export async function getUserMessageHistory(
  channelId: number,
  userId: number,
  cursor: number,
  signal: AbortSignal,
): Promise<UserCardHistoryPage> {
  const authorization = await waitForKickAuthorization(1_000);
  const response = await fetchJson(
    `https://kick.com/api/v2/channels/${channelId}/users/${userId}/messages?cursor=${cursor}`,
    signal,
    authorization ?? undefined,
  );
  const payload = asRecord(asRecord(response)?.data) ?? asRecord(response);
  const rawMessages = payload?.messages;
  const messages = Array.isArray(rawMessages)
    ? rawMessages.flatMap((value) => {
        const message = asRecord(value);
        const id = message?.id;
        const content = message?.content;
        const createdAt = message?.created_at;
        return typeof id === 'string' && typeof content === 'string' && typeof createdAt === 'string'
          ? [{ id, content, createdAt }]
          : [];
      })
    : [];
  const nextCursor = Number(payload?.cursor);

  return {
    messages,
    cursor: Number.isSafeInteger(nextCursor) && nextCursor > 0 && nextCursor !== cursor ? nextCursor : null,
  };
}
