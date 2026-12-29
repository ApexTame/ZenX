import { readPositiveInteger, unwrapRecord } from '~/common/objects';
import { HttpError, raceAbort, sleepAbortable } from '~/lib/http';
import { KickApi, kickJson, kickRequest } from '~/lib/Kick/request';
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

const restrictionWrites = new Map<string, Promise<void>>();
const restrictionListeners = new Set<(channel: string, userId: number) => void>();

export function subscribeLocalRestrictions(listener: (channel: string, userId: number) => void): () => void {
  restrictionListeners.add(listener);
  return () => restrictionListeners.delete(listener);
}

async function writeRestriction(
  channelSlug: string,
  userId: number,
  candidates: ModerationCandidate[],
  signal?: AbortSignal,
  canDispatch?: () => boolean,
  isUndo = false,
): Promise<void> {
  // DELETE lifts the current restriction. Keep all endpoint attempts together for this channel and user.
  const channel = channelSlug.toLowerCase();
  const key = `${channel}:${userId}`;
  let previous = restrictionWrites.get(key);
  while (previous) {
    await raceAbort(previous, signal);
    previous = restrictionWrites.get(key);
  }
  const pending = requestFirst(candidates, signal, canDispatch, (confirmed) => {
    // A successful /undo consumes its own record. Manual releases and uncertain writes supersede it.
    if (isUndo && confirmed) return;
    restrictionListeners.forEach((listener) => listener(channel, userId));
  });
  restrictionWrites.set(
    key,
    pending.catch(() => undefined),
  );
  try {
    await pending;
  } finally {
    restrictionWrites.delete(key);
  }
}

async function requestFirst(
  candidates: ModerationCandidate[],
  signal?: AbortSignal,
  canDispatch?: () => boolean,
  onRestriction?: (confirmed: boolean) => void,
): Promise<void> {
  let lastError: unknown = null;
  const checkEligibility = (): void => {
    signal?.throwIfAborted();
    if (canDispatch && !canDispatch()) throw new DOMException('Moderation target changed.', 'AbortError');
  };
  // Authorization can resolve after a newer moderation decision, even on the first endpoint.
  const request: typeof fetch = async (input, init) => {
    checkEligibility();
    if (!onRestriction) return fetch(input, init);
    let response: Response | undefined;
    try {
      response = await fetch(input, init);
      return response;
    } finally {
      // A lost response can still mean Kick applied the change before its chat event arrived.
      if (!response || response.ok || response.status >= 500 || response.status === 408) onRestriction(!!response?.ok);
    }
  };

  for (const candidate of candidates) {
    try {
      checkEligibility();
      await kickRequest(candidate.url, { ...candidate.options, auth: true, xsrf: true, signal, request });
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

export async function getModerationAccess(channelSlug: string, signal?: AbortSignal): Promise<ModerationAccess> {
  const encodedSlug = encodeURIComponent(channelSlug);
  const options = { auth: true, xsrf: true, signal, allowStatuses: [401, 403], timeoutMs: 10_000 };
  const [role, userResponse] = await Promise.all([
    kickJson(`${KickApi.origin}/api/v2/channels/${encodedSlug}/me`, options),
    kickJson(`${KickApi.origin}/api/v1/user`, options),
  ]);
  const channelRole = unwrapRecord(role);
  const userId = readPositiveInteger(unwrapRecord(userResponse)?.id);
  if (role === null || userResponse === null) return { canModerate: false, broadcaster: false, userId };
  if (!channelRole || !userId) throw new Error('Kick did not confirm the moderation identity.');
  const broadcaster = isEnabled(channelRole?.is_broadcaster);

  return {
    canModerate: broadcaster || isEnabled(channelRole?.is_moderator) || isEnabled(channelRole?.is_super_admin),
    broadcaster,
    userId,
  };
}

export function deleteMessage(
  chatroomId: number,
  messageId: string,
  signal?: AbortSignal,
  canDispatch?: () => boolean,
): Promise<void> {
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
    canDispatch,
  );
}

export function pinMessage(
  channelSlug: string,
  messageId: string,
  duration = 120,
  signal?: AbortSignal,
): Promise<void> {
  return requestFirst(
    [
      {
        url: `${KickApi.origin}/api/v2/channels/${encodeURIComponent(channelSlug)}/pinned-message`,
        options: { method: 'POST', json: { message_id: messageId, duration } },
      },
    ],
    signal,
  );
}

export function timeoutUser(
  channelSlug: string,
  userId: number,
  username: string,
  minutes = 10,
  signal?: AbortSignal,
  reason = '',
  canDispatch?: () => boolean,
): Promise<void> {
  const duration = Math.max(1, Math.floor(minutes));
  return writeRestriction(
    channelSlug,
    userId,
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
    canDispatch,
  );
}

export function banUser(
  channelSlug: string,
  userId: number,
  username: string,
  signal?: AbortSignal,
  reason = '',
  canDispatch?: () => boolean,
): Promise<void> {
  const url = `${KickApi.origin}/api/v2/channels/${encodeURIComponent(channelSlug)}/bans`;
  return writeRestriction(
    channelSlug,
    userId,
    [
      { url, options: { method: 'POST', json: { banned_username: username, permanent: true, reason } } },
      { url, options: { method: 'POST', json: { banned_user_id: userId, permanent: true, reason } } },
    ],
    signal,
    canDispatch,
  );
}

interface CrossChannelOperator {
  signal: AbortSignal;
  operatorId: number;
}

interface SharedRuleOptions extends CrossChannelOperator {
  reason: string;
  canTarget: (channelSlug: string) => Promise<boolean>;
}

async function moderateUserAcrossChannels(
  channelSlugs: string[],
  excludedChannelSlug: string | null,
  applyAction: (channelSlug: string) => Promise<void>,
  operator: CrossChannelOperator | SharedRuleOptions,
): Promise<CrossChannelModerationResult[]> {
  const excludedChannel = excludedChannelSlug?.toLowerCase() ?? null;
  const targets = [...new Set(channelSlugs.map((channel) => channel.toLowerCase()))].filter(
    (channel) => channel && channel !== excludedChannel,
  );
  const results: CrossChannelModerationResult[] = [];
  const { signal, operatorId } = operator;

  for (let index = 0; index < targets.length; index += 1) {
    const channelSlug = targets[index];
    signal.throwIfAborted();
    try {
      const access = await getModerationAccess(channelSlug, signal);
      signal.throwIfAborted();
      if (
        !access.canModerate ||
        access.userId !== operatorId ||
        ('canTarget' in operator && !(await operator.canTarget(channelSlug)))
      ) {
        results.push({ channelSlug, success: false });
      } else {
        signal.throwIfAborted();
        await applyAction(channelSlug);
        results.push({ channelSlug, success: true });
      }
    } catch {
      signal.throwIfAborted();
      results.push({ channelSlug, success: false });
    }
    if (index < targets.length - 1) await sleepAbortable(250, signal);
  }

  return results;
}

export function banUserAcrossChannels(
  channelSlugs: string[],
  currentChannelSlug: string,
  userId: number,
  username: string,
  rule: SharedRuleOptions,
): Promise<CrossChannelModerationResult[]> {
  return moderateUserAcrossChannels(
    channelSlugs,
    currentChannelSlug,
    (channelSlug) => banUser(channelSlug, userId, username, rule.signal, rule.reason),
    rule,
  );
}

export function banUserInAllModeratedChannels(
  channelSlugs: string[],
  currentChannelSlug: string,
  userId: number,
  username: string,
  operator: CrossChannelOperator,
): Promise<CrossChannelModerationResult[]> {
  return moderateUserAcrossChannels(
    [...channelSlugs, currentChannelSlug],
    null,
    (channelSlug) => banUser(channelSlug, userId, username, operator.signal),
    operator,
  );
}

export function timeoutUserAcrossChannels(
  channelSlugs: string[],
  currentChannelSlug: string,
  userId: number,
  username: string,
  minutes: number,
  rule: SharedRuleOptions,
): Promise<CrossChannelModerationResult[]> {
  return moderateUserAcrossChannels(
    channelSlugs,
    currentChannelSlug,
    (channelSlug) => timeoutUser(channelSlug, userId, username, minutes, rule.signal, rule.reason),
    rule,
  );
}

export function unbanUser(
  channelSlug: string,
  userId: number,
  username: string,
  signal?: AbortSignal,
  ownsRestriction?: () => boolean,
): Promise<void> {
  const baseUrl = `${KickApi.origin}/api/v2/channels/${encodeURIComponent(channelSlug)}/bans`;
  return writeRestriction(
    channelSlug,
    userId,
    [username, String(userId)].map((identifier) => ({
      url: `${baseUrl}/${encodeURIComponent(identifier)}`,
      options: { method: 'DELETE' },
    })),
    signal,
    ownsRestriction,
    !!ownsRestriction,
  );
}
