import type { CurrentUser } from '~/types/user';
import { waitForKickAuthorization } from '~/lib/kickAuth';

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function readPath(value: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((current, key) => asRecord(current)?.[key], value);
}

function getString(records: unknown[], paths: string[]): string | null {
  for (const record of records) {
    for (const path of paths) {
      const value = readPath(record, path);
      if (typeof value === 'string' && value.trim()) return value;
    }
  }

  return null;
}

export function normalizeCurrentUser(value: unknown, profile?: unknown): CurrentUser | null {
  const response = asRecord(value);
  const user = asRecord(response?.data) ?? response;
  const profiles = Array.isArray(profile) ? profile : [profile];
  const id = Number(user?.id);
  const sources = [user, ...profiles];
  const username = getString(sources, ['username', 'data.username', 'user.username']);

  if (!Number.isFinite(id) || !username) return null;

  return {
    id,
    username,
    slug:
      getString(profiles, ['slug', 'data.slug', 'channel.slug', 'data.channel.slug']) ??
      getString([user], ['slug', 'channel.slug']) ??
      username.toLocaleLowerCase().replace(/_/gu, '-'),
    profileImageUrl: getString(sources, [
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

async function fetchUser(url: string, signal: AbortSignal, authenticated = false): Promise<unknown> {
  try {
    const authorization = authenticated ? await waitForKickAuthorization() : null;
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

export async function getCurrentUser(signal: AbortSignal): Promise<CurrentUser | null> {
  const response = await fetchUser('https://kick.com/api/v1/user', signal, true);
  const user = normalizeCurrentUser(response);

  if (!user || user.profileImageUrl) return user;

  const encodedUsername = encodeURIComponent(user.username);
  const publicUser = await fetchUser(`https://kick.com/api/v1/users/${encodedUsername}`, signal);
  const resolvedUser = normalizeCurrentUser(response, publicUser) ?? user;
  const channel = await fetchUser(`https://kick.com/api/v1/channels/${encodeURIComponent(resolvedUser.slug)}`, signal);
  return normalizeCurrentUser(response, [publicUser, channel]);
}
