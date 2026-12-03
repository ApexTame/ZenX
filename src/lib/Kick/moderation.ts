import { unwrapRecord } from '~/common/objects';
import { HttpError, sleepAbortable } from '~/lib/http';
import { KickApi, kickOptionalJson, kickRequest } from '~/lib/Kick/request';
import type { KickRequestOptions } from '~/lib/Kick/request';

export interface ModerationAccess {
  canModerate: boolean;
  broadcaster: boolean;
  userId: number | null;
}

export interface CrossChannelModerationResult {
  channelSlug: string;
  success: boolean;
}

const fallbackStatuses = new Set([400, 404, 405, 422]);

interface ModerationCandidate {
  url: string;
  options: KickRequestOptions;
}

async function requestFirst(candidates: ModerationCandidate[], signal?: AbortSignal): Promise<void> {
  let lastError: unknown = null;

  for (const candidate of candidates) {
    try {
      signal?.throwIfAborted();
      await kickRequest(candidate.url, { ...candidate.options, auth: true, xsrf: true, signal });
      return;
    } catch (error) {
      // Only a rejected endpoint/schema permits a fallback. Retrying an ambiguous
      // network failure can apply the same moderation action twice.
      if (signal?.aborted || !(error instanceof HttpError) || !fallbackStatuses.has(error.status)) throw error;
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
    kickOptionalJson(`${KickApi.origin}/api/v2/channels/${encodedSlug}/me`, { auth: true, xsrf: true, signal }),
    kickOptionalJson(`${KickApi.origin}/api/v1/user`, { auth: true, xsrf: true, signal }),
  ]);
  const channelRole = unwrapRecord(role);
  const user = unwrapRecord(userResponse);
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
        url: `${KickApi.origin}/api/v2/chatrooms/${chatroomId}/messages/${encodedMessageId}`,
        options: { method: 'DELETE' },
      },
      { url: `${KickApi.origin}/api/v2/messages/${encodedMessageId}`, options: { method: 'DELETE' } },
    ],
    signal,
  );
}

export function pinMessage(channelSlug: string, messageId: string, duration = 120): Promise<void> {
  return requestFirst([
    {
      url: `${KickApi.origin}/api/v2/channels/${encodeURIComponent(channelSlug)}/pinned-message`,
      options: { method: 'POST', json: { message_id: messageId, duration } },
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
        url: `${KickApi.origin}/api/v2/channels/${encodeURIComponent(channelSlug)}/bans`,
        options: { method: 'POST', json: { banned_username: username, duration, permanent: false, reason } },
      },
      {
        url: `${KickApi.origin}/api/v1/moderation/timeout`,
        options: {
          method: 'POST',
          json: { channel_slug: channelSlug, user_id: userId, duration: duration * 60, reason },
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
  const url = `${KickApi.origin}/api/v2/channels/${encodeURIComponent(channelSlug)}/bans`;
  return requestFirst(
    [
      { url, options: { method: 'POST', json: { banned_username: username, permanent: true, reason } } },
      { url, options: { method: 'POST', json: { banned_user_id: userId, permanent: true, reason } } },
    ],
    signal,
  );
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
    if (index < targets.length - 1) await sleepAbortable(250);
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
  const baseUrl = `${KickApi.origin}/api/v2/channels/${encodeURIComponent(channelSlug)}/bans`;
  return requestFirst(
    [username, String(userId)].map((identifier) => ({
      url: `${baseUrl}/${encodeURIComponent(identifier)}`,
      options: { method: 'DELETE' },
    })),
    signal,
  );
}
