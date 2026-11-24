import { asRecord } from '~/common/objects';
import { kickApiRequest } from '~/lib/Kick/request';

export interface ModerationAccess {
  canModerate: boolean;
  broadcaster: boolean;
  userId: number | null;
}

export interface CrossChannelModerationResult {
  channelSlug: string;
  success: boolean;
}

async function request(url: string, options: RequestInit, signal?: AbortSignal): Promise<Response> {
  return kickApiRequest(url, options, signal);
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

async function requestFirst(
  requests: Array<{ url: string; options: RequestInit }>,
  signal?: AbortSignal,
): Promise<void> {
  let lastError: unknown = null;

  for (const candidate of requests) {
    try {
      signal?.throwIfAborted();
      await request(candidate.url, candidate.options, signal);
      return;
    } catch (error) {
      // Only a rejected endpoint/schema permits a fallback. Retrying an ambiguous
      // network failure can apply the same moderation action twice.
      if (signal?.aborted || !(error instanceof Error) || !/\((?:400|404|405|422)\)/u.test(error.message)) throw error;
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

export function deleteMessage(chatroomId: number, messageId: string, signal?: AbortSignal): Promise<void> {
  const encodedMessageId = encodeURIComponent(messageId);
  return requestFirst(
    [
      {
        url: `https://kick.com/api/v2/chatrooms/${chatroomId}/messages/${encodedMessageId}`,
        options: { method: 'DELETE' },
      },
      { url: `https://kick.com/api/v2/messages/${encodedMessageId}`, options: { method: 'DELETE' } },
    ],
    signal,
  );
}

export function pinMessage(channelSlug: string, messageId: string, duration = 120): Promise<void> {
  return requestFirst([
    {
      url: `https://kick.com/api/v2/channels/${encodeURIComponent(channelSlug)}/pinned-message`,
      options: {
        method: 'POST',
        body: JSON.stringify({ message_id: messageId, duration }),
      },
    },
  ]);
}

export function timeoutUser(
  channelSlug: string,
  userId: number,
  username: string,
  minutes = 10,
  signal?: AbortSignal,
  reason = '',
): Promise<void> {
  const duration = Math.max(1, Math.floor(minutes));
  return requestFirst(
    [
      {
        url: `https://kick.com/api/v2/channels/${encodeURIComponent(channelSlug)}/bans`,
        options: {
          method: 'POST',
          body: JSON.stringify({ banned_username: username, duration, permanent: false, reason }),
        },
      },
      {
        url: 'https://kick.com/api/v1/moderation/timeout',
        options: {
          method: 'POST',
          body: JSON.stringify({ channel_slug: channelSlug, user_id: userId, duration: duration * 60, reason }),
        },
      },
    ],
    signal,
  );
}

export function banUser(
  channelSlug: string,
  userId: number,
  username: string,
  signal?: AbortSignal,
  reason = '',
): Promise<void> {
  const url = `https://kick.com/api/v2/channels/${encodeURIComponent(channelSlug)}/bans`;
  return requestFirst(
    [
      {
        url,
        options: { method: 'POST', body: JSON.stringify({ banned_username: username, permanent: true, reason }) },
      },
      {
        url,
        options: { method: 'POST', body: JSON.stringify({ banned_user_id: userId, permanent: true, reason }) },
      },
    ],
    signal,
  );
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function moderateUserAcrossChannels(
  channelSlugs: string[],
  excludedChannelSlug: string | null,
  applyAction: (channelSlug: string) => Promise<void>,
): Promise<CrossChannelModerationResult[]> {
  const excludedChannel = excludedChannelSlug?.toLocaleLowerCase() ?? null;
  const targets = [...new Set(channelSlugs.map((channel) => channel.toLocaleLowerCase()))].filter(
    (channel) => channel && channel !== excludedChannel,
  );
  const results: CrossChannelModerationResult[] = [];

  for (let index = 0; index < targets.length; index += 1) {
    const channelSlug = targets[index];
    if (!channelSlug) continue;
    const controller = new AbortController();
    try {
      const access = await getModerationAccess(channelSlug, controller.signal);
      if (!access.canModerate) {
        results.push({ channelSlug, success: false });
      } else {
        await applyAction(channelSlug);
        results.push({ channelSlug, success: true });
      }
    } catch {
      results.push({ channelSlug, success: false });
    }
    if (index < targets.length - 1) await wait(250);
  }

  return results;
}

export function banUserAcrossChannels(
  channelSlugs: string[],
  currentChannelSlug: string,
  userId: number,
  username: string,
): Promise<CrossChannelModerationResult[]> {
  return moderateUserAcrossChannels(channelSlugs, currentChannelSlug, (channelSlug) =>
    banUser(channelSlug, userId, username),
  );
}

export function banUserInAllModeratedChannels(
  channelSlugs: string[],
  currentChannelSlug: string,
  userId: number,
  username: string,
): Promise<CrossChannelModerationResult[]> {
  return moderateUserAcrossChannels([...channelSlugs, currentChannelSlug], null, (channelSlug) =>
    banUser(channelSlug, userId, username),
  );
}

export function timeoutUserAcrossChannels(
  channelSlugs: string[],
  currentChannelSlug: string,
  userId: number,
  username: string,
  minutes: number,
): Promise<CrossChannelModerationResult[]> {
  return moderateUserAcrossChannels(channelSlugs, currentChannelSlug, (channelSlug) =>
    timeoutUser(channelSlug, userId, username, minutes),
  );
}

export function unbanUser(channelSlug: string, userId: number, username: string, signal?: AbortSignal): Promise<void> {
  const baseUrl = `https://kick.com/api/v2/channels/${encodeURIComponent(channelSlug)}/bans`;
  return requestFirst(
    [username, String(userId)].map((identifier) => ({
      url: `${baseUrl}/${encodeURIComponent(identifier)}`,
      options: { method: 'DELETE' },
    })),
    signal,
  );
}
