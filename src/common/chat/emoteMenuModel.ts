import type { ChatEmote, EmoteFilter, EmoteSet } from '~/types/emotes';

export type SuggestionArrow = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';

interface IndexedEmote {
  emote: ChatEmote;
  searchName: string;
}

interface EmoteMenuIndex {
  suggestions: IndexedEmote[];
  sets: { set: EmoteSet; entries: IndexedEmote[] }[];
}

const menuIndexes = new WeakMap<ChatEmote[], EmoteMenuIndex>();
const emoteCollator = new Intl.Collator();

function getMenuIndex(emotes: ChatEmote[]): EmoteMenuIndex {
  const cached = menuIndexes.get(emotes);
  if (cached) return cached;
  const entries = emotes.map((emote) => ({ emote, searchName: emote.name.toLocaleLowerCase() }));
  const groups = new Map<string, { set: EmoteSet; entries: IndexedEmote[] }>();
  for (const entry of entries) {
    const { emote } = entry;
    const key = `${emote.provider}:${emote.scope}:${emote.setName}`;
    let group = groups.get(key);
    if (!group) {
      group = { set: { key, name: emote.setName, avatarUrl: emote.avatarUrl, emotes: [] }, entries: [] };
      groups.set(key, group);
    }
    group.set.avatarUrl ||= emote.avatarUrl;
    group.entries.push(entry);
  }
  const sets = [...groups.values()];
  const kickChannelAvatar = sets.find(
    ({ set, entries }) =>
      entries[0]?.emote.provider === 'kick' && entries[0]?.emote.scope === 'channel' && set.avatarUrl,
  )?.set.avatarUrl;
  for (const group of sets) {
    group.entries.sort((first, second) => {
      const accessDifference = Number(Boolean(first.emote.locked)) - Number(Boolean(second.emote.locked));
      return accessDifference || emoteCollator.compare(first.emote.name, second.emote.name);
    });
    group.set.emotes = group.entries.map(({ emote }) => emote);
    if (kickChannelAvatar && group.set.emotes[0]?.provider === 'seventv' && group.set.emotes[0]?.scope === 'channel') {
      group.set.avatarUrl = kickChannelAvatar;
    }
  }
  sets.sort((first, second) => getSetOrder(first.set) - getSetOrder(second.set));
  const index = {
    suggestions: entries
      .filter(({ emote }) => !emote.locked)
      .sort((first, second) => emoteCollator.compare(first.emote.name, second.emote.name)),
    sets,
  };
  menuIndexes.set(emotes, index);
  return index;
}

export function getQuickEmoteQuery(value: string): string | null {
  return value.match(/(?:^|\s)([\w-]{1,40})$/u)?.[1] ?? null;
}

export function getMatchingEmotes(emotes: ChatEmote[], query: string, limit = 8): ChatEmote[] {
  if (limit <= 0) return [];
  const search = query.toLocaleLowerCase();
  const starts: ChatEmote[] = [];
  const contains: ChatEmote[] = [];
  for (const { emote, searchName } of getMenuIndex(emotes).suggestions) {
    if (searchName.startsWith(search)) {
      starts.push(emote);
      if (starts.length >= limit) break;
    } else if (contains.length < limit && searchName.includes(search)) {
      contains.push(emote);
    }
  }
  return [...starts, ...contains].slice(0, limit);
}

export function getSuggestionIndex(index: number, count: number, key: SuggestionArrow, columns = 2): number {
  if (count < 1) return 0;
  const offset = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : key === 'ArrowUp' ? -columns : columns;
  return (index + offset + count) % count;
}

function getSetOrder(set: EmoteSet): number {
  const emote = set.emotes[0];
  if (emote?.scope === 'channel') return emote.provider === 'seventv' ? 0 : 1;
  if (emote?.scope === 'global') return emote.provider === 'kick' ? 2 : 3;
  return 4;
}

export function createEmoteSets(emotes: ChatEmote[], filter: EmoteFilter, query: string): EmoteSet[] {
  const search = query.trim().toLocaleLowerCase();
  const result: EmoteSet[] = [];
  for (const { set, entries } of getMenuIndex(emotes).sets) {
    const emote = set.emotes[0];
    if (!emote) continue;
    if (filter === 'channel' && emote.scope !== 'channel') continue;
    if (filter === 'seventv' && emote.provider !== 'seventv') continue;
    if (filter === 'other' && emote.scope !== 'other-channel') continue;
    if (!search) {
      result.push(set);
      continue;
    }
    const matching = entries.filter(({ searchName }) => searchName.includes(search)).map(({ emote }) => emote);
    if (matching.length) result.push({ ...set, emotes: matching });
  }
  return result;
}
