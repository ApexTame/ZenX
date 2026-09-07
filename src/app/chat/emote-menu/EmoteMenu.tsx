import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createEmoteSets } from '~/common/chat/emoteMenuModel';
import { getEmoteKey } from '~/common/emotes';
import { getFavoriteEmotes, setFavoriteEmote } from '~/db/chatData';
import type { ChatEmote, EmoteFilter } from '~/types/emotes';
import { EmoteMenuHeader } from '~/app/chat/emote-menu/EmoteMenuHeader';
import { EmoteMenuTabs } from '~/app/chat/emote-menu/EmoteMenuTabs';
import { EmoteSet } from '~/app/chat/emote-menu/EmoteSet';

interface EmoteMenuProps {
  emotes: ChatEmote[];
  loading: boolean;
  onClose: () => void;
  onSelect: (emote: ChatEmote) => void;
}

export function EmoteMenu({ emotes, loading, onClose, onSelect }: EmoteMenuProps): React.JSX.Element {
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
    setFavorites((current) => {
      const next = new Set(current);
      const key = getEmoteKey(emote);
      const favorite = !next.has(key);
      if (favorite) next.add(key);
      else next.delete(key);
      void setFavoriteEmote(key, favorite);
      return next;
    });
  };

  return (
    <div className="zenx-emote-menu" aria-label="ZenX emote menu">
      <EmoteMenuHeader query={query} searchInput={searchInput} onQueryChange={setQuery} onClose={onClose} />
      <EmoteMenuTabs selected={filter} onSelect={setFilter} />
      <div className="zenx-emote-menu-body">
        {loading && <div className="zenx-emote-menu-empty">Loading emotes…</div>}
        {!loading && !sets.length && <div className="zenx-emote-menu-empty">No emotes found.</div>}
        {!loading &&
          sets.map((set) => (
            <EmoteSet
              key={set.key}
              set={set}
              collapsed={collapsedSets.has(set.key)}
              favorites={favorites}
              onSelect={onSelect}
              onToggleFavorite={toggleFavorite}
              onToggle={() => toggleSet(set.key)}
            />
          ))}
      </div>
    </div>
  );
}
