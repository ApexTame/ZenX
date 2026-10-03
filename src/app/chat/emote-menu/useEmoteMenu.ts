import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createEmoteSets } from '~/common/chat/emoteMenuModel';
import { getEmoteKey } from '~/common/emotes';
import { getFavoriteEmotes, setFavoriteEmote } from '~/db/chatData';
import type { ChatEmote, EmoteFilter } from '~/types/emotes';

export function useEmoteMenu(emotes: ChatEmote[]) {
  const [filter, setFilter] = useState<EmoteFilter>('all');
  const [query, setQuery] = useState('');
  const [collapsedSets, setCollapsedSets] = useState<Set<string>>(() => new Set());
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set());
  const searchInput = useRef<HTMLInputElement>(null);
  const deferredQuery = useDeferredValue(query);
  const sets = useMemo(() => {
    const result = createEmoteSets(emotes, filter, deferredQuery);
    if (filter !== 'all') return result;
    const search = deferredQuery.trim().toLocaleLowerCase();
    const favoriteEmotes = emotes
      .filter(
        (emote) => favorites.has(getEmoteKey(emote)) && (!search || emote.name.toLocaleLowerCase().includes(search)),
      )
      .sort((first, second) => {
        const accessDifference = Number(Boolean(first.locked)) - Number(Boolean(second.locked));
        return accessDifference || first.name.localeCompare(second.name);
      });
    return favoriteEmotes.length
      ? [{ key: 'favorites', name: 'Favorite Emotes', emotes: favoriteEmotes }, ...result]
      : result;
  }, [deferredQuery, emotes, favorites, filter]);

  useEffect(() => searchInput.current?.focus(), []);

  useEffect(() => {
    let active = true;
    void getFavoriteEmotes().then((storedFavorites) => {
      if (active) setFavorites(storedFavorites);
    });
    return (): void => {
      active = false;
    };
  }, []);

  const toggleSet = (key: string): void => {
    setCollapsedSets((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleFavorite = (emote: ChatEmote): void => {
    const key = getEmoteKey(emote);
    const favorite = !favorites.has(key);
    void setFavoriteEmote(key, favorite);
    setFavorites((current) => {
      const next = new Set(current);
      if (favorite) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  return { filter, query, collapsedSets, favorites, searchInput, sets, setFilter, setQuery, toggleSet, toggleFavorite };
}
