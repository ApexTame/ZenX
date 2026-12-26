import { resolveEmoteImageUrl } from '~/common/emotes';
import { asRecord, readString } from '~/common/objects';
import { fetchJson } from '~/lib/http';
import { getSevenTvUserConnection, parseSevenTvActiveEmote, SevenTvApiBase } from '~/lib/seventv/api';
import type { SevenTvEmoteParseContext } from '~/lib/seventv/api';
import type { ChatEmote, EmoteLoadResult } from '~/types/emotes';

function parseSevenTvSet(values: unknown[], context: SevenTvEmoteParseContext): ChatEmote[] {
  const emotes: ChatEmote[] = [];
  for (const rawEmote of values) {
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
  const emotes = asRecord(global)?.emotes;
  if (!Array.isArray(emotes)) throw new Error('Invalid 7TV global emote set.');
  return { emotes: parseSevenTvSet(emotes, { scope: 'global', setName: 'Global Emotes' }), seventvSetId: null };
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
  if (!set) return { emotes: [], seventvSetId: null };
  if (!Array.isArray(set.emotes)) throw new Error('Invalid 7TV channel emote set.');
  const channelName = readString(resource, 'username') ?? channelSlug;
  return {
    emotes: parseSevenTvSet(set.emotes, {
      scope: 'channel',
      setName: `${channelName} 7TV Emotes`,
      avatarUrl: resolveEmoteImageUrl(readString(resource?.user, 'avatar_url')),
    }),
    seventvSetId: readString(set, 'id'),
  };
}
