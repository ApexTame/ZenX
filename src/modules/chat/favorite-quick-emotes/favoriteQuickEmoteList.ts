import { getEmoteKey } from '~/common/emotes';
import type { ChatEmote } from '~/types/emotes';

export function getFavoriteQuickEmotes(emotes: ChatEmote[], favorites: Set<string>): ChatEmote[] {
  return emotes
    .filter((emote) => !emote.locked && favorites.has(getEmoteKey(emote)))
    .sort((first, second) => first.name.localeCompare(second.name));
}
