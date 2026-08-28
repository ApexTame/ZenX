import type { ChatEmote, EmoteFilter, EmoteMap, EmoteSet } from '~/types/emotes';

export type SuggestionArrow = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';

export function getQuickEmoteQuery(value: string): string | null {
  return value.match(/(?:^|\s)([\w-]{1,40})$/u)?.[1] ?? null;
}

export function getMatchingEmotes(emotes: ChatEmote[], query: string, limit = 8): ChatEmote[] {
  const search = query.toLocaleLowerCase();
  return emotes
    .filter((emote) => !emote.locked && emote.name.toLocaleLowerCase().includes(search))
    .sort((left, right) => {
      const leftStarts = Number(!left.name.toLocaleLowerCase().startsWith(search));
      const rightStarts = Number(!right.name.toLocaleLowerCase().startsWith(search));
      return leftStarts - rightStarts || left.name.localeCompare(right.name);
    })
    .slice(0, limit);
}

export function getSuggestionIndex(index: number, count: number, key: SuggestionArrow, columns = 2): number {
  if (count < 1) return 0;
  const offset = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : key === 'ArrowUp' ? -columns : columns;
  return (index + offset + count) % count;
}

export function getEmoteKey(emote: ChatEmote): string {
  return `${emote.provider}:${emote.id}`;
}

export function getSevenTvSrcSet(imageUrl: string): string {
  const oneScale = imageUrl.replace('/2x.webp', '/1x.webp');
  const fourScale = imageUrl.replace('/2x.webp', '/4x.webp');
  return `${oneScale} 1x, ${imageUrl} 2x, ${fourScale} 4x`;
}

export function formatKickSetName(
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

export function formatSevenTvSetName(channelName: string, scope: ChatEmote['scope']): string {
  return scope !== 'global' ? `${channelName} 7TV Emotes` : 'Global Emotes';
}

export function mergeEmotes(...collections: ChatEmote[][]): ChatEmote[] {
  const emotes = new Map<string, ChatEmote>();

  for (const collection of collections) {
    for (const emote of collection) emotes.set(getEmoteKey(emote), emote);
  }

  return [...emotes.values()];
}

export function createEmoteMap(emotes: ChatEmote[]): EmoteMap {
  return new Map(emotes.map((emote) => [emote.name, emote]));
}

function getSetOrder(set: EmoteSet): number {
  const emote = set.emotes[0];
  if (emote?.scope === 'channel') return emote.provider === 'seventv' ? 0 : 1;
  if (emote?.scope === 'global') return emote.provider === 'kick' ? 2 : 3;
  return 4;
}

export function createEmoteSets(emotes: ChatEmote[], filter: EmoteFilter, query: string): EmoteSet[] {
  const search = query.trim().toLocaleLowerCase();
  const sets = new Map<string, EmoteSet>();

  for (const emote of emotes) {
    if (filter === 'channel' && emote.scope !== 'channel') continue;
    if (filter === 'seventv' && emote.provider !== 'seventv') continue;
    if (filter === 'other' && emote.scope !== 'other-channel') continue;
    if (search && !emote.name.toLocaleLowerCase().includes(search)) continue;

    const key = `${emote.provider}:${emote.scope}:${emote.setName}`;
    const set = sets.get(key) ?? { key, name: emote.setName, avatarUrl: emote.avatarUrl, emotes: [] };
    set.avatarUrl ||= emote.avatarUrl;
    set.emotes.push(emote);
    sets.set(key, set);
  }

  return [...sets.values()]
    .map((set) => ({
      ...set,
      emotes: set.emotes.sort((first, second) => {
        const accessDifference = Number(Boolean(first.locked)) - Number(Boolean(second.locked));
        return accessDifference || first.name.localeCompare(second.name);
      }),
    }))
    .sort((first, second) => getSetOrder(first) - getSetOrder(second));
}
