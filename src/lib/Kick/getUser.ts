import type { CurrentUser, UserCardMessage, UserCardProfile, UserCardRole, UserCardRoles } from '~/types/user';
import type { KickChatBadge, KickChatBadgeImage, KickChatSender } from '~/types/chat';
import { waitForKickAuthorization, kickApiRequest } from '~/lib/Kick/request';

import { asRecord, readPath } from '~/common/objects';
import { parseLiveChatMessage } from '~/common/chat/messages';

export interface UserCardHistoryPage {
  messages: UserCardMessage[];
  cursor: number | null;
}

export function normalizeCurrentUser(value: unknown, profile?: unknown): CurrentUser | null {
  const response = asRecord(value);
  const user = asRecord(response?.data) ?? response;
  const profiles = Array.isArray(profile) ? profile : [profile];
  const sources = [user, ...profiles];
  const id = firstNumber(sources, ['id', 'data.id', 'user.id', 'data.user.id']);
  const username = firstString(sources, ['username', 'data.username', 'user.username']);

  if (id === null || !username) return null;

  return {
    id,
    username,
    slug:
      firstString(profiles, ['slug', 'data.slug', 'channel.slug', 'data.channel.slug']) ??
      firstString([user], ['slug', 'channel.slug']) ??
      username.toLocaleLowerCase().replace(/_/gu, '-'),
    profileImageUrl: firstString(sources, [
      'profile_pic',
      'profile_thumb',
      'profile_picture',
      'data.profile_pic',
      'data.profile_thumb',
      'data.user.profile_pic',
      'data.user.profile_thumb',
      'user.profile_pic',
      'user.profile_thumb',
      'channel.user.profile_pic',
    ]),
  };
}

export async function getCurrentUser(signal: AbortSignal): Promise<CurrentUser | null> {
  const authorization = await waitForKickAuthorization();
  const response = await fetchJson('https://kick.com/api/v1/user', signal, authorization ?? undefined);
  const user = normalizeCurrentUser(response);

  if (!user || user.profileImageUrl) return user;

  const encodedUsername = encodeURIComponent(user.username);
  const publicUser = await fetchJson(`https://kick.com/api/v1/users/${encodedUsername}`, signal);
  const resolvedUser = normalizeCurrentUser(response, publicUser) ?? user;
  const channel = await fetchJson(`https://kick.com/api/v1/channels/${encodeURIComponent(resolvedUser.slug)}`, signal);
  return normalizeCurrentUser(response, [publicUser, channel]);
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

export async function getPublicUserProfile(username: string, signal: AbortSignal): Promise<CurrentUser | null> {
  const slug = encodeURIComponent(username.toLocaleLowerCase().replace(/_/gu, '-'));
  const channelResponse = asRecord(await fetchJson(`https://kick.com/api/v2/channels/${slug}`, signal));
  const channel = asRecord(channelResponse?.data) ?? channelResponse;
  const owner = normalizeCurrentUser(channel?.user, channel);
  const matchingOwner = owner?.username.toLocaleLowerCase() === username.toLocaleLowerCase() ? owner : null;
  if (matchingOwner?.profileImageUrl) return matchingOwner;

  const response = await fetchJson(`https://kick.com/api/v1/users/${encodeURIComponent(username)}`, signal);
  return normalizeCurrentUser(response) ?? matchingOwner;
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
  return ['is_banned', 'banned', 'ban.is_banned', 'ban.active'].some((path) => readPath(source, path) === true);
}

export async function getUserCardProfile(
  channelSlug: string,
  sender: KickChatSender,
  signal: AbortSignal,
): Promise<UserCardProfile> {
  const username = encodeURIComponent(sender.username);
  const slug = encodeURIComponent(sender.slug || sender.username);
  const channelUser = waitForKickAuthorization(500).then((authorization) =>
    fetchJson(
      `https://kick.com/api/v2/channels/${encodeURIComponent(channelSlug)}/users/${username}`,
      signal,
      authorization ?? undefined,
    ),
  );
  const requests = await Promise.all([
    channelUser,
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
    banned: readUserModerationActive(requests[0]),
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
        if (typeof id !== 'string' || typeof content !== 'string' || typeof createdAt !== 'string') return [];
        const parsed = parseLiveChatMessage('ChatMessageEvent', message);
        return [
          {
            id,
            content,
            createdAt,
            ...(parsed ? { sender: parsed.sender, reply: parsed.reply, moderationState: parsed.moderationState } : {}),
          },
        ];
      })
    : [];
  const nextCursor = Number(payload?.cursor);

  return {
    messages,
    cursor: Number.isSafeInteger(nextCursor) && nextCursor > 0 && nextCursor !== cursor ? nextCursor : null,
  };
}

const roleKeys: UserCardRole[] = ['moderator', 'vip', 'og'];

function matchesUser(value: unknown, sender: KickChatSender): boolean {
  const record = asRecord(value);
  if (!record) return false;
  const id = Number(record.id ?? record.user_id);
  const username = String(record.username ?? record.slug ?? '').toLocaleLowerCase();
  return (
    id === sender.id || username === sender.username.toLocaleLowerCase() || username === sender.slug.toLocaleLowerCase()
  );
}

export function responseHasUserRole(response: unknown, role: UserCardRole, sender: KickChatSender): boolean {
  const root = asRecord(response);
  const payload = root?.data ?? response;
  if (Array.isArray(payload)) return payload.some((candidate) => matchesUser(candidate, sender));
  const data = asRecord(payload);
  if (!data) return false;
  const values = [data[role], data[`${role}s`], data.users, data.items].filter((value) => value !== undefined);
  return values.some((value) =>
    Array.isArray(value) ? value.some((candidate) => matchesUser(candidate, sender)) : matchesUser(value, sender),
  );
}

function getRoleEndpoint(channelSlug: string, role: UserCardRole): string {
  return `https://kick.com/api/internal/v1/channels/${encodeURIComponent(channelSlug)}/community/${role}s`;
}

export async function getUserCardRoles(
  channelSlug: string,
  sender: KickChatSender,
  signal: AbortSignal,
): Promise<UserCardRoles> {
  const roles = await Promise.all(
    roleKeys.map(async (role) => {
      const response = await kickApiRequest(getRoleEndpoint(channelSlug, role), { method: 'GET' }, signal);
      return responseHasUserRole(await response.json(), role, sender);
    }),
  );
  return { moderator: roles[0] ?? false, vip: roles[1] ?? false, og: roles[2] ?? false };
}

export async function setUserCardRole(
  channelSlug: string,
  sender: KickChatSender,
  role: UserCardRole,
  enabled: boolean,
): Promise<void> {
  const endpoint = getRoleEndpoint(channelSlug, role);
  await kickApiRequest(
    enabled ? endpoint : `${endpoint}/${encodeURIComponent(sender.username)}`,
    enabled ? { method: 'POST', body: JSON.stringify({ username: sender.username }) } : { method: 'DELETE' },
  );
}
