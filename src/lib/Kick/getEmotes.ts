import { resolveEmoteImageUrl } from '~/common/emotes';
import { asRecord, readString } from '~/common/objects';
import { KickApi, kickJson } from '~/lib/Kick/request';
import type { ChatEmote, EmoteScope } from '~/types/emotes';

export interface KickSetContext {
  fallbackScope: EmoteScope;
  channelSlug: string;
  canUseSubscriberOnly: boolean;
  channelId?: number;
  channelUserId?: number;
  fallbackAvatarUrl?: string;
}

export function canUseKickSubscriberEmotes(accessValue: unknown): boolean {
  const access = asRecord(accessValue);
  return (
    Boolean(access?.subscription) ||
    access?.is_broadcaster === true ||
    asRecord(access?.channel_roles)?.is_broadcaster === true
  );
}

function isCurrentKickSet(
  set: Record<string, unknown>,
  index: number,
  channelName: string,
  context: KickSetContext,
): boolean {
  if (context.fallbackScope !== 'channel') return false;
  if (readString(set, 'slug')?.toLowerCase() === context.channelSlug.toLowerCase()) return true;
  if (channelName.toLowerCase() === context.channelSlug.toLowerCase()) return true;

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

export function parseKickSets(value: unknown, context: KickSetContext): ChatEmote[] {
  if (!Array.isArray(value)) return [];
  const emotes: ChatEmote[] = [];

  for (const [index, rawSet] of value.entries()) {
    const set = asRecord(rawSet);
    if (!set || !Array.isArray(set.emotes)) continue;
    const setId = String(set.id ?? '').toLowerCase();
    const sourceName = readString(set, 'name');
    const user = asRecord(set.user);
    const sourceChannelName = sourceName?.replace(/\s+emotes$/iu, '').trim() ?? '';
    const owner = readString(user, 'username') ?? readString(set, 'slug');
    const channelName = owner ?? sourceChannelName;
    const isGlobal =
      /^(?:global|emojis?|collectibles?)$/u.test(setId) ||
      (!owner && /^(?:global|emojis?|collectibles?)$/iu.test(sourceChannelName));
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
  const identity = `${setId} ${sourceName ?? ''}`.toLowerCase();
  if (identity.includes('emoji')) return 'Emojis';
  if (identity.includes('collectible')) return 'Collectibles';
  if (identity.includes('global')) return 'Global';
  return sourceName?.replace(/\s+emotes$/iu, '').trim() || 'Global';
}

export async function getKickEmotes(
  context: KickSetContext,
  signal: AbortSignal,
): Promise<{ globalEmotes: ChatEmote[] | null; channelEmotes: ChatEmote[] | null }> {
  const encodedSlug = encodeURIComponent(context.channelSlug);
  const [global, channel, viewerAccess] = await Promise.allSettled([
    kickJson(`${KickApi.origin}/emotes/kick`, { signal, errorLabel: 'Kick emotes request failed' }),
    kickJson(`${KickApi.origin}/emotes/${encodedSlug}`, {
      auth: true,
      signal,
      errorLabel: 'Kick emotes request failed',
    }),
    kickJson(`${KickApi.origin}/api/v2/channels/${encodedSlug}/me`, {
      auth: true,
      signal,
      errorLabel: 'Kick emotes request failed',
    }),
  ]);
  if (signal.aborted) throw signal.reason;

  const canUseSubscriberOnly = viewerAccess.status === 'fulfilled' && canUseKickSubscriberEmotes(viewerAccess.value);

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
