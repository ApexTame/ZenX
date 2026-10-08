import { useLayoutEffect, useSyncExternalStore } from 'react';
import { retainChannelEmotes } from '~/store/emotes/emoteSession';
import { getEmoteLoadState, getLoadedEmoteList, getLoadedEmotes, subscribeToEmotes } from '~/store/emotes/emoteStore';
import type { ChatEmote, EmoteMap } from '~/types/emotes';

export function useChannelEmotes(channelSlug: string, host: HTMLElement, userId: number | null): void {
  useLayoutEffect(
    () => (channelSlug ? retainChannelEmotes(channelSlug, host, userId) : undefined),
    [channelSlug, host, userId],
  );
}

export function useLoadedEmotes(): EmoteMap {
  return useSyncExternalStore(subscribeToEmotes, getLoadedEmotes);
}

export function useLoadedEmoteList(): ChatEmote[] {
  return useSyncExternalStore(subscribeToEmotes, getLoadedEmoteList);
}

export function useEmoteLoadState(): ReturnType<typeof getEmoteLoadState> {
  return useSyncExternalStore(subscribeToEmotes, getEmoteLoadState);
}
