import { resolveEmoteImageUrl } from '~/common/emotes';
import { asRecord, readString } from '~/common/objects';
import { waitForKickAuthorization } from '~/lib/Kick/request';
import type { ChatEmote, EmoteScope } from '~/types/emotes';

export interface KickSetContext {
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
  if (readString(set, 'slug')?.toLocaleLowerCase() === context.channelSlug.toLocaleLowerCase()) return true;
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

async function fetchJson(url: string, signal: AbortSignal, authorization?: string): Promise<unknown> {
  const response = await fetch(url, {
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'X-App-Platform': 'web',
      ...(authorization ? { Authorization: authorization } : {}),
    },
    signal,
  });
  if (!response.ok) throw new Error(`Kick emotes request failed (${response.status}).`);
  return response.json();
}

async function fetchAuthenticatedJson(url: string, signal: AbortSignal): Promise<unknown> {
  const authorization = await waitForKickAuthorization(3_000, signal);
  return fetchJson(url, signal, authorization ?? undefined);
}

export function parseKickSets(value: unknown, context: KickSetContext): ChatEmote[] {
  if (!Array.isArray(value)) return [];
  const emotes: ChatEmote[] = [];

  for (const [index, rawSet] of value.entries()) {
    const set = asRecord(rawSet);
    if (!set || !Array.isArray(set.emotes)) continue;
    const setId = String(set.id ?? '').toLocaleLowerCase();
    const sourceName = readString(set, 'name');
    const identity = `${setId} ${sourceName ?? ''}`.toLocaleLowerCase();
    const user = asRecord(set.user);
    const sourceChannelName = sourceName?.replace(/\s+emotes$/iu, '').trim() ?? '';
    const channelName = readString(user, 'username') ?? readString(set, 'slug') ?? sourceChannelName;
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
      scope === 'global'
        ? undefined
        : (resolveEmoteImageUrl(readString(user, 'profile_pic')) ?? context.fallbackAvatarUrl);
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

function formatKickSetName(
  setId: string,
  sourceName: string | null,
  channelName: string,
  scope: ChatEmote['scope'],
): string {
  if (scope !== 'global') return `${channelName} Emotes`;
  const identity = `${setId} ${sourceName ?? ''}`.toLocaleLowerCase();
  if (identity.includes('emoji')) return 'Emojis';
  if (identity.includes('collectible')) return 'Collectibles';
  if (identity.includes('global')) return 'Global';
  return sourceName?.replace(/\s+emotes$/iu, '').trim() || 'Global';
}

export async function getKickEmotes(
  context: KickSetContext,
  signal: AbortSignal,
): Promise<{ globalEmotes: ChatEmote[] | null; channelEmotes: ChatEmote[] | null }> {
  const [global, channel, viewerAccess] = await Promise.allSettled([
    fetchJson('https://kick.com/emotes/kick', signal),
    fetchAuthenticatedJson('https://kick.com/emotes/' + encodeURIComponent(context.channelSlug), signal),
    fetchAuthenticatedJson(
      'https://kick.com/api/v2/channels/' + encodeURIComponent(context.channelSlug) + '/me',
      signal,
    ),
  ]);
  if (signal.aborted) throw signal.reason;
  const access = viewerAccess.status === 'fulfilled' ? asRecord(viewerAccess.value) : null;
  const canUseSubscriberOnly =
    Boolean(access?.subscription) ||
    access?.is_broadcaster === true ||
    asRecord(access?.channel_roles)?.is_broadcaster === true;
  return {
    globalEmotes:
      global.status === 'fulfilled' && Array.isArray(global.value)
        ? parseKickSets(global.value, { ...context, fallbackScope: 'global' })
        : null,
    channelEmotes:
      channel.status === 'fulfilled' && Array.isArray(channel.value)
        ? parseKickSets(channel.value, { ...context, canUseSubscriberOnly })
        : null,
  };
}
