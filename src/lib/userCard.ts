import type { KickChatSender } from '~/types/chat';
import type { UserCardHistoryPage, UserCardProfile } from '~/types/userCard';

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function readPath(value: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((current, key) => asRecord(current)?.[key], value);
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

async function fetchJson(url: string, signal: AbortSignal): Promise<unknown> {
  try {
    const response = await fetch(url, {
      credentials: 'include',
      headers: { Accept: 'application/json', 'X-App-Platform': 'web' },
      signal,
    });
    return response.ok ? response.json() : null;
  } catch (error) {
    if (signal.aborted) throw error;
    return null;
  }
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
    monthsSubscribed: firstNumber(sources, ['months_subscribed', 'subscription.months', 'subscribed_for']),
    isSubscribed: firstBoolean(sources, ['is_subscribed', 'subscribed', 'subscription.is_subscribed']),
    banned: firstBoolean(sources, ['is_banned', 'banned', 'ban.active']) === true,
  };
}

export async function getUserMessageHistory(
  channelId: number,
  userId: number,
  cursor: number,
  signal: AbortSignal,
): Promise<UserCardHistoryPage> {
  const response = await fetchJson(
    `https://kick.com/api/v2/channels/${channelId}/users/${userId}/messages?cursor=${cursor}`,
    signal,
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
