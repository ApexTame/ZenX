import type { ModerationAccess } from '~/types/moderation';
import { waitForKickAuthorization } from '~/lib/kickAuth';

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function getXsrfToken(): string {
  if (typeof document === 'undefined') return '';
  const value = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/u)?.[1];
  return value ? decodeURIComponent(value) : '';
}

async function request(url: string, options: RequestInit, signal?: AbortSignal): Promise<Response> {
  const authorization = await waitForKickAuthorization();
  const response = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-App-Platform': 'web',
      'X-XSRF-TOKEN': getXsrfToken(),
      ...(authorization ? { Authorization: authorization } : {}),
      ...options.headers,
    },
    signal,
  });

  if (!response.ok) throw new Error(`Kick moderation request failed (${response.status}).`);
  return response;
}

async function readJson(url: string, signal: AbortSignal): Promise<Record<string, unknown> | null> {
  try {
    const response = await request(url, { method: 'GET' }, signal);
    return asRecord(await response.json());
  } catch (error) {
    if (signal.aborted) throw error;
    return null;
  }
}

async function requestFirst(requests: Array<{ url: string; options: RequestInit }>): Promise<void> {
  let lastError: unknown = null;

  for (const candidate of requests) {
    try {
      await request(candidate.url, candidate.options);
      return;
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Kick moderation request failed.');
}

function isEnabled(value: unknown): boolean {
  return value === true || value === 1 || value === '1' || value === 'true';
}

export async function getModerationAccess(channelSlug: string, signal: AbortSignal): Promise<ModerationAccess> {
  const encodedSlug = encodeURIComponent(channelSlug);
  const [role, userResponse] = await Promise.all([
    readJson(`https://kick.com/api/v2/channels/${encodedSlug}/me`, signal),
    readJson('https://kick.com/api/v1/user', signal),
  ]);
  const channelRole = asRecord(role?.data) ?? role;
  const user = asRecord(userResponse?.data) ?? userResponse;
  const userId = Number(user?.id);
  const broadcaster = isEnabled(channelRole?.is_broadcaster);

  return {
    canModerate: broadcaster || isEnabled(channelRole?.is_moderator) || isEnabled(channelRole?.is_super_admin),
    broadcaster,
    userId: Number.isFinite(userId) ? userId : null,
  };
}

export function deleteMessage(chatroomId: number, messageId: string): Promise<void> {
  const encodedMessageId = encodeURIComponent(messageId);
  return requestFirst([
    {
      url: `https://kick.com/api/v2/chatrooms/${chatroomId}/messages/${encodedMessageId}`,
      options: { method: 'DELETE' },
    },
    { url: `https://kick.com/api/v2/messages/${encodedMessageId}`, options: { method: 'DELETE' } },
  ]);
}

export function timeoutUser(channelSlug: string, userId: number, username: string, minutes = 10): Promise<void> {
  const duration = Math.max(1, Math.floor(minutes));
  return requestFirst([
    {
      url: `https://kick.com/api/v2/channels/${encodeURIComponent(channelSlug)}/bans`,
      options: {
        method: 'POST',
        body: JSON.stringify({ banned_username: username, duration, permanent: false, reason: '' }),
      },
    },
    {
      url: 'https://kick.com/api/v1/moderation/timeout',
      options: {
        method: 'POST',
        body: JSON.stringify({ channel_slug: channelSlug, user_id: userId, duration: duration * 60, reason: '' }),
      },
    },
  ]);
}

export function banUser(channelSlug: string, userId: number, username: string): Promise<void> {
  const url = `https://kick.com/api/v2/channels/${encodeURIComponent(channelSlug)}/bans`;
  return requestFirst([
    {
      url,
      options: { method: 'POST', body: JSON.stringify({ banned_username: username, permanent: true, reason: '' }) },
    },
    {
      url,
      options: { method: 'POST', body: JSON.stringify({ banned_user_id: userId, permanent: true, reason: '' }) },
    },
  ]);
}

export interface CrossChannelBanResult {
  channelSlug: string;
  success: boolean;
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export async function banUserAcrossChannels(
  channelSlugs: string[],
  currentChannelSlug: string,
  userId: number,
  username: string,
): Promise<CrossChannelBanResult[]> {
  const currentChannel = currentChannelSlug.toLocaleLowerCase();
  const targets = [...new Set(channelSlugs.map((channel) => channel.toLocaleLowerCase()))].filter(
    (channel) => channel && channel !== currentChannel,
  );
  const results: CrossChannelBanResult[] = [];

  for (let index = 0; index < targets.length; index += 1) {
    const channelSlug = targets[index];
    if (!channelSlug) continue;
    const controller = new AbortController();
    try {
      const access = await getModerationAccess(channelSlug, controller.signal);
      if (!access.canModerate) {
        results.push({ channelSlug, success: false });
      } else {
        await banUser(channelSlug, userId, username);
        results.push({ channelSlug, success: true });
      }
    } catch {
      results.push({ channelSlug, success: false });
    }
    if (index < targets.length - 1) await wait(250);
  }

  return results;
}

export function unbanUser(channelSlug: string, userId: number, username: string): Promise<void> {
  const baseUrl = `https://kick.com/api/v2/channels/${encodeURIComponent(channelSlug)}/bans`;
  return requestFirst(
    [username, String(userId)].map((identifier) => ({
      url: `${baseUrl}/${encodeURIComponent(identifier)}`,
      options: { method: 'DELETE' },
    })),
  );
}
