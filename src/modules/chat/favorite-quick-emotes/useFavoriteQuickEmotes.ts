import { useEffect, useMemo } from 'react';
import { FavoriteEmotesSettingId, parseFavoriteEmotes } from '~/common/settings';
import { useLoadedEmoteList } from '~/composables/useEmotes';
import { useModuleSetting } from '~/composables/useModuleSetting';
import { log } from '~/lib/logger';
import { getFavoriteQuickEmotes } from '~/modules/chat/favorite-quick-emotes/favoriteQuickEmoteList';
import {
  prepareFavoriteQuickEmoteSender,
  sendFavoriteQuickEmote,
} from '~/modules/chat/favorite-quick-emotes/sendFavoriteQuickEmote';
import type { ChatEmote } from '~/types/emotes';

export function useFavoriteQuickEmotes(channelSlug: string) {
  const emotes = useLoadedEmoteList();
  const storedFavorites = useModuleSetting(FavoriteEmotesSettingId);
  const favoriteEmotes = useMemo(
    () => getFavoriteQuickEmotes(emotes, new Set(parseFavoriteEmotes(storedFavorites))),
    [emotes, storedFavorites],
  );

  const hasFavorites = favoriteEmotes.length > 0;
  useEffect(() => {
    if (channelSlug && hasFavorites) return prepareFavoriteQuickEmoteSender(channelSlug);
  }, [channelSlug, hasFavorites]);

  const sendEmote = (emote: ChatEmote): void => {
    if (!channelSlug) return;
    sendFavoriteQuickEmote(channelSlug, emote).catch((error: unknown) => {
      log.warn(`Unable to send favorite emote ${emote.name} (site/kick)`, error);
    });
  };

  return { favoriteEmotes, sendEmote };
}
