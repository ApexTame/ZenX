import { createEmoteMap } from '~/common/emotes';
import type { ChatEmote, EmoteMap } from '~/types/emotes';

type EmoteListener = (emotes: EmoteMap) => void;

let currentEmotes: EmoteMap = new Map();
const listeners = new Set<EmoteListener>();

export function getLoadedEmotes(): EmoteMap {
  return currentEmotes;
}

export function setLoadedEmotes(emotes: ChatEmote[]): void {
  currentEmotes = createEmoteMap(emotes);
  listeners.forEach((listener) => listener(currentEmotes));
}

export function subscribeToEmotes(listener: EmoteListener): () => void {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
}
