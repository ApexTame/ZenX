import type { CurrentUser, UserCardMessage, UserCardProfile, UserCardRole, UserCardRoles } from '~/types/user';
import type { KickChatBadge, KickChatBadgeImage, KickChatSender } from '~/types/chat';
import { KickApi, kickJson, kickOptionalJson, kickRequest } from '~/lib/Kick/request';
import { asRecord, readPath, readString, unwrapRecord } from '~/common/objects';
import { parseLiveChatMessage } from '~/common/chat/messages';

export interface UserCardHistoryPage {
  messages: UserCardMessage[];
  cursor: number | null;
}

function usernameToSlug(username: string): string {
  return username.toLowerCase().replace(/_/gu, '-');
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

function firstArray(sources: unknown[], paths: string[], required: boolean): unknown[] | null {
  for (const source of sources) {
    for (const path of paths) {
      const value = readPath(source, path);
      if (Array.isArray(value)) return value;
      if (required && value !== undefined) throw new Error('Kick returned invalid badge data.');
    }
  }
  return null;
}

function getProfileBadges(
  sources: unknown[],
  requireBadges = false,
): { badges: KickChatBadge[]; badgesV2: KickChatBadgeImage[] } {
  const values = firstArray(
    sources,
    ['identity.badges', 'badges', 'user.identity.badges', 'user.badges'],
    requireBadges,
  );
  const explicitImages = firstArray(
    sources,
    ['identity.badges_v2', 'badges_v2', 'user.identity.badges_v2', 'user.badges_v2'],
    requireBadges,
  );
  if (requireBadges && !values && !explicitImages) throw new Error('Kick did not return badge data.');

  const badges: KickChatBadge[] = [];
  const badgesV2: KickChatBadgeImage[] = [];
  for (const list of [explicitImages, values]) {
    if (!list) continue;
    for (const value of list) {
      const badge = asRecord(value);
      const type = list === values ? readString(badge, 'type') : null;
      const name = readString(badge, 'name');
      const text = readString(badge, 'text') ?? name;
      const badgeType = readString(badge, 'badge_type');
      const imageUrl = readString(badge, 'image_url');
      if (type && text) badges.push({ type, text });
      if (name && badgeType && imageUrl) {
        badgesV2.push({ name, badge_type: badgeType, image_url: imageUrl, selected: badge?.selected === true });
      } else if (requireBadges && !(type && text)) {
        throw new Error('Kick returned invalid badge data.');
      }
    }
  }
  return { badges, badgesV2 };
}

function fetchChannelUser(
  channelSlug: string,
  username: string,
  signal: AbortSignal,
  required = false,
): Promise<unknown> {
  const request = required ? kickJson : kickOptionalJson;
  return request(
    `${KickApi.origin}/api/v2/channels/${encodeURIComponent(channelSlug)}/users/${encodeURIComponent(username)}`,
    { auth: true, authTimeoutMs: 500, signal },
  );
}

export function normalizeCurrentUser(value: unknown, profile?: unknown): CurrentUser | null {
  const user = unwrapRecord(value);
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
      usernameToSlug(username),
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
  const response = await kickOptionalJson(`${KickApi.origin}/api/v1/user`, { auth: true, signal });
  const user = normalizeCurrentUser(response);

  if (!user || user.profileImageUrl) return user;

  const publicUser = await kickOptionalJson(`${KickApi.origin}/api/v1/users/${encodeURIComponent(user.username)}`, {
    signal,
  });
  const resolvedUser = normalizeCurrentUser(response, publicUser) ?? user;
  const channel = await kickOptionalJson(`${KickApi.origin}/api/v1/channels/${encodeURIComponent(resolvedUser.slug)}`, {
    signal,
  });
  return normalizeCurrentUser(response, [publicUser, channel]);
}

export async function getPublicUserProfile(username: string, signal: AbortSignal): Promise<CurrentUser | null> {
  const slug = encodeURIComponent(usernameToSlug(username));
  const channel = unwrapRecord(await kickOptionalJson(`${KickApi.origin}/api/v2/channels/${slug}`, { signal }));
  const owner = normalizeCurrentUser(channel?.user, channel);
  const matchingOwner = owner?.username.toLowerCase() === username.toLowerCase() ? owner : null;
  if (matchingOwner?.profileImageUrl) return matchingOwner;

  const response = await kickOptionalJson(`${KickApi.origin}/api/v1/users/${encodeURIComponent(username)}`, { signal });
  return normalizeCurrentUser(response) ?? matchingOwner;
}

export async function getChannelUser(
  channelSlug: string,
  username: string,
  signal: AbortSignal,
  requireBadges = false,
): Promise<KickChatSender> {
  return readChannelUser(await fetchChannelUser(channelSlug, username, signal, true), requireBadges);
}

function readChannelUser(value: unknown, requireBadges = false): KickChatSender {
  const sources = [unwrapRecord(value)];
  const id = firstNumber(sources, ['id', 'user.id']);
  const resolvedUsername = firstString(sources, ['username', 'user.username']);
  if (!id || !Number.isSafeInteger(id) || id < 0 || !resolvedUsername)
    throw new Error('Kick returned an invalid user.');

  const badges = getProfileBadges(sources, requireBadges);
  return {
    id,
    username: resolvedUsername,
    slug: firstString(sources, ['slug', 'user.slug']) ?? resolvedUsername.toLowerCase(),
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
): Promise<boolean | null> {
  return readUserModerationActive(await fetchChannelUser(channelSlug, username, signal));
}

export function readUserModerationActive(response: unknown): boolean | null {
  if (readPath(response, 'status.error') === true) return null;
  const source = unwrapRecord(response);
  const flags = ['is_banned', 'banned', 'ban.is_banned', 'ban.active'].map((path) => readPath(source, path));
  if (flags.includes(true)) return true;
  return flags.includes(false) ? false : null;
}

export async function getChannelUserProfile(channelSlug: string, username: string, signal: AbortSignal) {
  const channelUser = await fetchChannelUser(channelSlug, username, signal, true);
  const sender = readChannelUser(channelUser);
  const profile = await getUserCardProfile(channelSlug, sender, signal, channelUser);
  return { sender, profile };
}

export async function getUserCardProfile(
  channelSlug: string,
  sender: KickChatSender,
  signal: AbortSignal,
  channelUser?: unknown,
): Promise<UserCardProfile> {
  const username = encodeURIComponent(sender.username);
  const slug = encodeURIComponent(sender.slug || sender.username);
  const requests = await Promise.all([
    channelUser ?? fetchChannelUser(channelSlug, sender.username, signal),
    kickOptionalJson(`${KickApi.origin}/api/v2/channels/${slug}`, { signal }),
    kickOptionalJson(`${KickApi.origin}/api/v1/users/${username}`, { signal }),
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
    banned: readUserModerationActive(requests[0]) ?? false,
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
  const response = await kickJson(
    `${KickApi.origin}/api/v2/channels/${channelId}/users/${userId}/messages?cursor=${cursor}`,
    {
      auth: true,
      authTimeoutMs: 1_000,
      signal,
    },
  );
  const payload = unwrapRecord(response);
  const rawMessages = payload?.messages;
  if (readPath(response, 'status.error') === true || !Array.isArray(rawMessages)) {
    throw new Error('Kick returned an invalid user history response.');
  }
  const messages = rawMessages.flatMap((value) => {
    const message = asRecord(value);
    const id = message?.id;
    const content = message?.content;
    const createdAt = message?.created_at;
    if (
      typeof id !== 'string' ||
      !id.trim() ||
      typeof content !== 'string' ||
      typeof createdAt !== 'string' ||
      !Number.isFinite(Date.parse(createdAt))
    )
      return [];
    const parsed = parseLiveChatMessage('ChatMessageEvent', message);
    return [
      {
        id,
        content,
        createdAt,
        ...(parsed ? { sender: parsed.sender, reply: parsed.reply, moderationState: parsed.moderationState } : {}),
      },
    ];
  });
  if (rawMessages.length && !messages.length) throw new Error('Kick returned no valid user history entries.');
  const rawCursor = payload?.cursor;
  const nextCursor = typeof rawCursor === 'string' ? Number(rawCursor) : (rawCursor ?? 0);
  if (typeof nextCursor !== 'number' || !Number.isSafeInteger(nextCursor) || nextCursor < 0) {
    throw new Error('Kick returned an invalid user history cursor.');
  }

  return {
    messages,
    cursor: nextCursor > 0 && nextCursor !== cursor ? nextCursor : null,
  };
}

const roleKeys: UserCardRole[] = ['moderator', 'vip', 'og'];

function matchesUser(value: unknown, sender: KickChatSender): boolean {
  const record = asRecord(value);
  if (!record) return false;
  const id = Number(record.id ?? record.user_id);
  const username = String(record.username ?? record.slug ?? '').toLowerCase();
  return id === sender.id || username === sender.username.toLowerCase() || username === sender.slug.toLowerCase();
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
  return `${KickApi.origin}/api/internal/v1/channels/${encodeURIComponent(channelSlug)}/community/${role}s`;
}

export async function getUserCardRoles(
  channelSlug: string,
  sender: KickChatSender,
  signal: AbortSignal,
): Promise<UserCardRoles> {
  const roles = await Promise.all(
    roleKeys.map(async (role) => {
      const payload = await kickJson(getRoleEndpoint(channelSlug, role), {
        method: 'GET',
        auth: true,
        xsrf: true,
        signal,
      });
      return responseHasUserRole(payload, role, sender);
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
  await kickRequest(
    enabled ? endpoint : `${endpoint}/${encodeURIComponent(sender.username)}`,
    enabled
      ? { method: 'POST', auth: true, xsrf: true, json: { username: sender.username } }
      : { method: 'DELETE', auth: true, xsrf: true },
  );
}
