import { useEffect, useMemo, useState } from 'react';
import { getKickRoute } from '~/common/kickRoute';
import { useLoadedEmoteList } from '~/composables/useEmotes';
import { getFavoriteEmotes, subscribeFavoriteEmotes } from '~/db/chatData';
import { log } from '~/lib/logger';
import { getFavoriteQuickEmotes } from '~/modules/favorite-quick-emotes/favoriteQuickEmoteList';
import {
  prepareFavoriteQuickEmoteSender,
  sendFavoriteQuickEmote,
} from '~/modules/favorite-quick-emotes/sendFavoriteQuickEmote';
import type { ChatEmote } from '~/types/emotes';

function getCurrentChannelSlug(): string {
  const route = getKickRoute(window.location.pathname, window.location.search, window.location.hostname);
  return route.kind === 'channel' || route.kind === 'popout' || route.kind === 'event' ? route.channelSlug : '';
}

export function useFavoriteQuickEmotes() {
  const emotes = useLoadedEmoteList();
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set());
  const favoriteEmotes = useMemo(() => getFavoriteQuickEmotes(emotes, favorites), [emotes, favorites]);
  const channelSlug = getCurrentChannelSlug();

  useEffect(() => {
    let active = true;
    const load = (): void => {
      void getFavoriteEmotes().then((storedFavorites) => {
        if (active) setFavorites(storedFavorites);
      });
    };

    load();
    const unsubscribe = subscribeFavoriteEmotes(load);
    return (): void => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!channelSlug) return;
    void prepareFavoriteQuickEmoteSender(channelSlug).catch(() => undefined);
  }, [channelSlug]);

  const sendEmote = (emote: ChatEmote): void => {
    if (!channelSlug) return;
    void sendFavoriteQuickEmote(channelSlug, emote).catch((error: unknown) => {
      log.warn(`Unable to send favorite emote ${emote.name} (site/kick)`, error);
    });
  };

  return { favoriteEmotes, sendEmote };
}
