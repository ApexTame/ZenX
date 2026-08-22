import { formatKickSetName, formatSevenTvSetName, mergeEmotes } from '~/common/emotes';
import { asRecord } from '~/common/objects';
import { waitForKickAuthorization } from '~/lib/kickAuth';
import type { ChatEmote, EmoteLoadResult, EmoteScope } from '~/types/emotes';

function getString(value: unknown, key: string): string | null {
  const property = asRecord(value)?.[key];
  return typeof property === 'string' && property.trim() ? property.trim() : null;
}

function resolveImageUrl(value: string | null): string | undefined {
  if (!value) return undefined;
  if (value.startsWith('//')) return `https:${value}`;
  if (value.startsWith('/')) return `https://kick.com${value}`;
  return value;
}

interface KickSetContext {
  fallbackScope: EmoteScope;
  channelSlug: string;
  canUseSubscriberOnly: boolean;
  channelId?: number;
  channelUserId?: number;
  fallbackAvatarUrl?: string;
}

function isCurrentKickSet(
  set: Record<string, unknown>,
  index: number,
  channelName: string,
  context: KickSetContext,
): boolean {
  if (context.fallbackScope !== 'channel') return false;
  if (channelName.toLocaleLowerCase() === context.channelSlug.toLocaleLowerCase()) return true;

  const matchesChannelId =
    context.channelId !== undefined &&
    (String(set.id ?? '') === String(context.channelId) ||
      (Array.isArray(set.emotes) &&
        set.emotes.some((rawEmote) => String(asRecord(rawEmote)?.channel_id ?? '') === String(context.channelId))));
  if (matchesChannelId) return true;

  if (
    context.channelUserId !== undefined &&
    (String(set.user_id ?? '') === String(context.channelUserId) ||
      String(set.id ?? '') === String(context.channelUserId))
  ) {
    return true;
  }

  return !channelName && index === 0;
}

async function fetchJson(url: string, signal: AbortSignal, includeCredentials = false): Promise<unknown> {
  try {
    const response = await fetch(url, {
      ...(includeCredentials ? { credentials: 'include' as const } : {}),
      headers: { Accept: 'application/json' },
      signal,
    });
    return response.ok ? response.json() : null;
  } catch (error) {
    if (signal.aborted) throw error;
    return null;
  }
}

async function fetchAuthenticatedJson(url: string, signal: AbortSignal): Promise<unknown> {
  try {
    const authorization = await waitForKickAuthorization();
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

function parseKickSets(value: unknown, context: KickSetContext): ChatEmote[] {
  if (!Array.isArray(value)) return [];
  const emotes: ChatEmote[] = [];

  for (const [index, rawSet] of value.entries()) {
    const set = asRecord(rawSet);
    if (!set || !Array.isArray(set.emotes)) continue;
    const setId = String(set.id ?? '').toLocaleLowerCase();
    const sourceName = getString(set, 'name');
    const identity = `${setId} ${sourceName ?? ''}`.toLocaleLowerCase();
    const user = asRecord(set.user);
    const sourceChannelName = sourceName?.replace(/\s+emotes$/iu, '').trim() ?? '';
    const channelName = getString(user, 'username') ?? getString(set, 'slug') ?? sourceChannelName;
    const isGlobal = /global|emoji|collectible/u.test(identity);
    const scope: EmoteScope = isGlobal
      ? 'global'
      : isCurrentKickSet(set, index, channelName, context)
        ? 'channel'
        : context.fallbackScope === 'channel'
          ? 'other-channel'
          : context.fallbackScope;
    const displayChannelName = channelName || context.channelSlug;
    const avatarUrl =
      scope === 'global' ? undefined : (resolveImageUrl(getString(user, 'profile_pic')) ?? context.fallbackAvatarUrl);
    const setName = formatKickSetName(setId, sourceName, displayChannelName, scope);
    const canUseSubscriberOnly = scope !== 'channel' || context.canUseSubscriberOnly;

    for (const rawEmote of set.emotes) {
      const emote = asRecord(rawEmote);
      const id = Number(emote?.id);
      const name = emote?.name;
      if (!Number.isFinite(id) || typeof name !== 'string' || !name) continue;
      const subscriberOnly = emote?.subscribers_only === true;
      emotes.push({
        id: String(id),
        name,
        imageUrl: `https://files.kick.com/emotes/${id}/fullsize`,
        provider: 'kick',
        scope,
        setName,
        ...(avatarUrl ? { avatarUrl } : {}),
        ...(subscriberOnly ? { subscriberOnly: true } : {}),
        ...(subscriberOnly && !canUseSubscriberOnly ? { locked: true } : {}),
      });
    }
  }

  return emotes;
}

function parseSevenTvSet(
  value: unknown,
  scope: EmoteScope,
  fallbackName: string,
  fallbackAvatarUrl?: string,
): ChatEmote[] {
  const resource = asRecord(value);
  const rawSet = scope === 'channel' ? asRecord(resource?.emote_set) : resource;
  if (!rawSet || !Array.isArray(rawSet.emotes)) return [];
  const channelName = getString(resource, 'username') ?? fallbackName;
  const profile = asRecord(resource?.user);
  const avatarUrl =
    scope === 'channel' ? (fallbackAvatarUrl ?? resolveImageUrl(getString(profile, 'avatar_url'))) : undefined;
  const setName = formatSevenTvSetName(channelName, scope);
  const emotes: ChatEmote[] = [];

  for (const rawEmote of rawSet.emotes) {
    const activeEmote = asRecord(rawEmote);
    const data = asRecord(activeEmote?.data);
    const id = data?.id;
    const name = activeEmote?.name;
    if (typeof id !== 'string' || typeof name !== 'string' || !name) continue;
    emotes.push({
      id,
      name,
      imageUrl: `https://cdn.7tv.app/emote/${id}/2x.webp`,
      provider: 'seventv',
      scope,
      setName,
      ...(avatarUrl ? { avatarUrl } : {}),
    });
  }

  return emotes;
}

export async function getEmotesWithContext(
  channelSlug: string,
  channelId: number,
  channelUserId: number,
  signal: AbortSignal,
): Promise<EmoteLoadResult> {
  const [kickGlobal, kickChannel, sevenTvGlobal, sevenTvChannel, viewerAccess, channelProfile] = await Promise.all([
    fetchJson('https://kick.com/emotes/kick', signal, true),
    fetchAuthenticatedJson(`https://kick.com/emotes/${encodeURIComponent(channelSlug)}`, signal),
    fetchJson('https://7tv.io/v3/emote-sets/global', signal),
    fetchJson(`https://7tv.io/v3/users/KICK/${channelUserId}`, signal),
    fetchAuthenticatedJson(`https://kick.com/api/v2/channels/${encodeURIComponent(channelSlug)}/me`, signal),
    fetchJson(`https://kick.com/api/v1/channels/${encodeURIComponent(channelSlug)}`, signal, true),
  ]);
  const access = asRecord(viewerAccess);
  const canUseSubscriberOnly = access?.is_subscribed === true || access?.is_broadcaster === true;

  const kickChannelEmotes = parseKickSets(kickChannel, {
    fallbackScope: 'channel',
    channelSlug,
    channelId,
    channelUserId,
    canUseSubscriberOnly,
  });
  const channelUser = asRecord(asRecord(channelProfile)?.user);
  const channelAvatarUrl =
    resolveImageUrl(getString(channelUser, 'profile_pic')) ??
    kickChannelEmotes.find((emote) => emote.scope === 'channel')?.avatarUrl;

  const sevenTvResource = asRecord(sevenTvChannel);
  const seventvSetId = getString(sevenTvResource?.emote_set, 'id');

  return {
    emotes: mergeEmotes(
      parseKickSets(kickGlobal, { fallbackScope: 'global', channelSlug, canUseSubscriberOnly: true }),
      kickChannelEmotes,
      parseSevenTvSet(sevenTvGlobal, 'global', 'Global'),
      parseSevenTvSet(sevenTvChannel, 'channel', channelSlug, channelAvatarUrl),
    ),
    seventvSetId,
  };
}

export async function getEmotes(
  channelSlug: string,
  channelId: number,
  channelUserId: number,
  signal: AbortSignal,
): Promise<ChatEmote[]> {
  return (await getEmotesWithContext(channelSlug, channelId, channelUserId, signal)).emotes;
}
