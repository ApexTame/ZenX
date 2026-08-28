import { useEffect, useMemo, useState } from 'react';
import { getEmoteKey } from '~/common/emotes';
import { getKickRoute } from '~/common/playback';
import { useLoadedEmoteList } from '~/composables/useEmotes';
import { getFavoriteEmotes, subscribeFavoriteEmotes } from '~/db/chatData';
import { log } from '~/common/logger';
import { getFavoriteQuickEmotes } from '~/modules/favorite-quick-emotes/favoriteQuickEmoteList';
import {
  prepareFavoriteQuickEmoteSender,
  sendFavoriteQuickEmote,
} from '~/modules/favorite-quick-emotes/sendFavoriteQuickEmote';
import type { ChatEmote } from '~/types/emotes';

function getCurrentChannelSlug(): string {
  const route = getKickRoute(window.location.pathname, window.location.search, window.location.hostname);
  return route.kind === 'channel' || route.kind === 'popout' ? route.channelSlug : '';
}

export function FavoriteQuickEmotes(): React.JSX.Element {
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

  return (
    <div className={`zenx-favorite-quick-emotes${favoriteEmotes.length ? '' : ' empty'}`}>
      {favoriteEmotes.map((emote) => (
        <button
          key={getEmoteKey(emote)}
          title={emote.name}
          aria-label={`Send ${emote.name}`}
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => sendEmote(emote)}
        >
          <img src={emote.imageUrl} alt={emote.name} draggable={false} decoding="async" />
        </button>
      ))}
    </div>
  );
}
