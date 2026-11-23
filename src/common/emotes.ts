import type { ChatEmote, EmoteMap } from '~/types/emotes';

const kickEmoteIndexes = new WeakMap<EmoteMap, Map<string, ChatEmote>>();

export function getEmoteKey(emote: ChatEmote): string {
  return `${emote.provider}:${emote.id}`;
}

export function mergeEmotes(...collections: ChatEmote[][]): ChatEmote[] {
  const emotes = new Map<string, ChatEmote>();

  for (const collection of collections) {
    for (const emote of collection) emotes.set(`${getEmoteKey(emote)}:${emote.name}:${emote.scope}`, emote);
  }

  return [...emotes.values()];
}

export function createEmoteMap(emotes: ChatEmote[]): EmoteMap {
  const result: EmoteMap = new Map();
  const kick = new Map<string, ChatEmote>();
  // Channel names win over globals; keep explicit Kick IDs independent of name collisions.
  for (const emote of emotes) {
    const previous = result.get(emote.name);
    if (!previous || emote.scope === 'channel' || previous.scope !== 'channel') result.set(emote.name, emote);
    if (emote.provider === 'kick') kick.set(emote.id, emote);
  }
  kickEmoteIndexes.set(result, kick);
  return result;
}

export function resolveEmoteImageUrl(value: string | null): string | undefined {
  if (!value) return undefined;
  if (value.startsWith('//')) return `https:${value}`;
  if (value.startsWith('/')) return `https://kick.com${value}`;
  return value;
}

export function getNativeKickEmote(emotes: EmoteMap, id: string): ChatEmote | undefined {
  return kickEmoteIndexes.get(emotes)?.get(id);
}
