import type { ChatEmote, SeventvEmoteUpdate, EmoteMap } from '~/types/emotes';
import { createEmoteMap } from '~/common/emotes';

const listeners = new Set<() => void>();
const updateListeners = new Set<(update: SeventvEmoteUpdate) => void>();
let currentEmotes: EmoteMap = new Map();
let currentEmoteList: ChatEmote[] = [];
let state = { channelSlug: '', loading: false };

export function getEmoteIdentity(emote: ChatEmote): string {
  return `${emote.provider}:${emote.scope}:${emote.id}:${emote.name}`;
}

function equal(first: ChatEmote, second: ChatEmote): boolean {
  return (
    first.imageUrl === second.imageUrl &&
    first.setName === second.setName &&
    first.avatarUrl === second.avatarUrl &&
    first.zeroWidth === second.zeroWidth &&
    first.locked === second.locked &&
    first.subscriberOnly === second.subscriberOnly
  );
}

export function getLoadedEmotes(): EmoteMap {
  return currentEmotes;
}
export function getLoadedEmoteList(): ChatEmote[] {
  return currentEmoteList;
}
export function getEmoteLoadState(): typeof state {
  return state;
}

export function setLoadedEmotes(channelSlug: string, emotes: ChatEmote[], loading: boolean): void {
  const previous = new Map(currentEmoteList.map((emote) => [getEmoteIdentity(emote), emote]));
  const next = emotes.map((emote) => {
    const stored = previous.get(getEmoteIdentity(emote));
    return stored && equal(stored, emote) ? stored : emote;
  });
  const changed =
    next.length !== currentEmoteList.length || next.some((emote, index) => emote !== currentEmoteList[index]);
  const stateChanged = state.channelSlug !== channelSlug || state.loading !== loading;
  if (!changed && !stateChanged) return;
  if (changed) {
    currentEmoteList = next;
    currentEmotes = createEmoteMap(next);
  }
  if (stateChanged) state = { channelSlug, loading };
  listeners.forEach((listener) => listener());
}

export function applySeventvEmoteUpdate(emotes: ChatEmote[], update: SeventvEmoteUpdate): ChatEmote[] {
  const withoutCurrent = emotes.filter(
    (emote) =>
      !(
        emote.provider === 'seventv' &&
        emote.scope === 'channel' &&
        emote.id === update.emote.id &&
        emote.name === update.emote.name
      ),
  );
  return update.action === 'added' ? [...withoutCurrent, update.emote] : withoutCurrent;
}

export function publishEmoteUpdate(update: SeventvEmoteUpdate): void {
  if (state.channelSlug === update.channelSlug) updateListeners.forEach((listener) => listener(update));
}

export function subscribeToEmotes(listener: () => void): () => void {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
}

export function subscribeToEmoteUpdates(listener: (update: SeventvEmoteUpdate) => void): () => void {
  updateListeners.add(listener);
  return (): void => {
    updateListeners.delete(listener);
  };
}
