import type { ChatEmote, SeventvEmoteUpdate, EmoteMap } from '~/types/emotes';
import { createEmoteMap } from '~/common/emotes';

export function applySeventvEmoteUpdate(emotes: ChatEmote[], update: SeventvEmoteUpdate): ChatEmote[] {
  const withoutCurrent = emotes.filter(
    (emote) => !(emote.provider === 'seventv' && emote.scope === 'channel' && emote.id === update.emote.id),
  );
  return update.action === 'added' ? [...withoutCurrent, update.emote] : withoutCurrent;
}

type EmoteListener = (emotes: EmoteMap) => void;

type EmoteListListener = (emotes: ChatEmote[]) => void;

type EmoteUpdateListener = (update: SeventvEmoteUpdate) => void;

let currentEmotes: EmoteMap = new Map();

let currentEmoteList: ChatEmote[] = [];

const listeners = new Set<EmoteListener>();

const listListeners = new Set<EmoteListListener>();

const updateListeners = new Set<EmoteUpdateListener>();

export function getLoadedEmotes(): EmoteMap {
  return currentEmotes;
}

export function getLoadedEmoteList(): ChatEmote[] {
  return currentEmoteList;
}

export function setLoadedEmotes(emotes: ChatEmote[]): void {
  currentEmoteList = emotes;
  currentEmotes = createEmoteMap(emotes);
  listeners.forEach((listener) => listener(currentEmotes));
  listListeners.forEach((listener) => listener(currentEmoteList));
}

export function applyLoadedEmoteUpdate(update: SeventvEmoteUpdate): ChatEmote[] {
  const emotes = applySeventvEmoteUpdate(currentEmoteList, update);
  setLoadedEmotes(emotes);
  updateListeners.forEach((listener) => listener(update));
  return emotes;
}

export function subscribeToEmotes(listener: EmoteListener): () => void {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
}

export function subscribeToEmoteList(listener: EmoteListListener): () => void {
  listListeners.add(listener);
  return (): void => {
    listListeners.delete(listener);
  };
}

export function subscribeToEmoteUpdates(listener: EmoteUpdateListener): () => void {
  updateListeners.add(listener);
  return (): void => {
    updateListeners.delete(listener);
  };
}
