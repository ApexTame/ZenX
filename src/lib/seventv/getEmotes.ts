import { asRecord } from '~/common/objects';
import type { ChatEmote, EmoteScope, EmoteLoadResult } from '~/types/emotes';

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

async function fetchJson(url: string, signal: AbortSignal, allowMissing = false): Promise<unknown> {
  const response = await fetch(url, { headers: { Accept: 'application/json' }, signal });
  if (allowMissing && response.status === 404) return null;
  if (!response.ok) throw new Error(`7TV emotes request failed (${response.status}).`);
  return response.json();
}

function parseSevenTvSet(value: unknown, scope: EmoteScope, fallbackName: string): ChatEmote[] {
  const resource = asRecord(value);
  const rawSet = scope === 'channel' ? asRecord(resource?.emote_set) : resource;
  if (!rawSet || !Array.isArray(rawSet.emotes)) return [];
  const channelName = getString(resource, 'username') ?? fallbackName;
  const profile = asRecord(resource?.user);
  const avatarUrl = scope === 'channel' ? resolveImageUrl(getString(profile, 'avatar_url')) : undefined;
  const setName = formatSevenTvSetName(channelName, scope);
  const emotes: ChatEmote[] = [];

  for (const rawEmote of rawSet.emotes) {
    const activeEmote = asRecord(rawEmote);
    const data = asRecord(activeEmote?.data);
    const id = data?.id;
    const name = activeEmote?.name;
    if (typeof id !== 'string' || typeof name !== 'string' || !name) continue;
    const flags = activeEmote.flags;
    emotes.push({
      id,
      name,
      imageUrl: `https://cdn.7tv.app/emote/${id}/2x.webp`,
      provider: 'seventv',
      scope,
      setName,
      zeroWidth: typeof flags === 'number' && (flags & 1) === 1,
      ...(avatarUrl ? { avatarUrl } : {}),
    });
  }

  return emotes;
}

function formatSevenTvSetName(channelName: string, scope: ChatEmote['scope']): string {
  return scope !== 'global' ? `${channelName} 7TV Emotes` : 'Global Emotes';
}

export async function getSevenTvGlobalEmotes(signal: AbortSignal): Promise<EmoteLoadResult> {
  const global = await fetchJson('https://7tv.io/v3/emote-sets/global', signal);
  if (!Array.isArray(asRecord(global)?.emotes)) throw new Error('Invalid 7TV global emote set.');
  return { emotes: parseSevenTvSet(global, 'global', 'Global'), seventvSetId: null };
}

export async function getSevenTvChannelEmotes(
  channelSlug: string,
  channelUserId: number,
  signal: AbortSignal,
): Promise<EmoteLoadResult> {
  const channel = await fetchJson('https://7tv.io/v3/users/KICK/' + channelUserId, signal, true);
  const resource = asRecord(channel);
  if (channel !== null && (!resource || !Object.hasOwn(resource, 'emote_set')))
    throw new Error('Invalid 7TV channel response.');
  const set = asRecord(resource?.emote_set);
  if (set && !Array.isArray(set.emotes)) throw new Error('Invalid 7TV channel emote set.');
  return {
    emotes: parseSevenTvSet(channel, 'channel', channelSlug),
    seventvSetId: getString(asRecord(channel)?.emote_set, 'id'),
  };
}
