import { resolveEmoteImageUrl } from '~/common/emotes';
import { asRecord, readString } from '~/common/objects';
import { fetchJson } from '~/lib/http';
import { getSevenTvUserConnection, parseSevenTvActiveEmote, SevenTvApiBase } from '~/lib/seventv/api';
import type { ChatEmote, EmoteLoadResult, EmoteScope } from '~/types/emotes';

function formatSevenTvSetName(channelName: string, scope: ChatEmote['scope']): string {
  return scope !== 'global' ? `${channelName} 7TV Emotes` : 'Global Emotes';
}

function parseSevenTvSet(value: unknown, scope: EmoteScope, fallbackName: string): ChatEmote[] {
  const resource = asRecord(value);
  const rawSet = scope === 'channel' ? asRecord(resource?.emote_set) : resource;
  if (!rawSet || !Array.isArray(rawSet.emotes)) return [];
  const channelName = readString(resource, 'username') ?? fallbackName;
  const profile = asRecord(resource?.user);
  const avatarUrl = scope === 'channel' ? resolveEmoteImageUrl(readString(profile, 'avatar_url')) : undefined;
  const context = { scope, setName: formatSevenTvSetName(channelName, scope), avatarUrl };

  const emotes: ChatEmote[] = [];
  for (const rawEmote of rawSet.emotes) {
    const parsed = parseSevenTvActiveEmote(rawEmote, context);
    if (parsed) emotes.push(parsed);
  }
  return emotes;
}

export async function getSevenTvGlobalEmotes(signal: AbortSignal): Promise<EmoteLoadResult> {
  const global = await fetchJson(`${SevenTvApiBase}/emote-sets/global`, {
    signal,
    errorLabel: '7TV emotes request failed',
  });
  if (!Array.isArray(asRecord(global)?.emotes)) throw new Error('Invalid 7TV global emote set.');
  return { emotes: parseSevenTvSet(global, 'global', 'Global'), seventvSetId: null };
}

export async function getSevenTvChannelEmotes(
  channelSlug: string,
  channelUserId: number,
  signal: AbortSignal,
): Promise<EmoteLoadResult> {
  const channel = await getSevenTvUserConnection(channelUserId, signal, '7TV emotes request failed');
  const resource = asRecord(channel);
  if (channel !== null && (!resource || !Object.hasOwn(resource, 'emote_set'))) {
    throw new Error('Invalid 7TV channel response.');
  }
  const set = asRecord(resource?.emote_set);
  if (set && !Array.isArray(set.emotes)) throw new Error('Invalid 7TV channel emote set.');
  return {
    emotes: parseSevenTvSet(channel, 'channel', channelSlug),
    seventvSetId: readString(set, 'id'),
  };
}
