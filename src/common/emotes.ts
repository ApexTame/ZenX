import type { ChatEmote, EmoteMap } from '~/types/emotes';

export function getEmoteKey(emote: ChatEmote): string {
  return `${emote.provider}:${emote.id}`;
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
