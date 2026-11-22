import { useDeferredValue, useMemo, useState } from 'react';
import { createEmoteSets } from '~/common/chat/emoteMenuModel';
import { isSubscriberEmote } from '~/modules/chat/auto-messages/autoMessageEmotes';
import { useAutoMessageEmotes } from '~/modules/chat/auto-messages/useAutoMessageEmotes';

export function useAutoMessageEmoteSearch(channel: string) {
  const source = useAutoMessageEmotes(channel);
  const [search, setSearch] = useState({ query: '', filter: 'all', limit: 80 });
  const query = useDeferredValue(search.query.trim().toLowerCase());
  const filters = useMemo(
    () => [
      { value: 'all', label: 'All emotes' },
      { value: 'subscriptions', label: 'My subscriptions' },
      { value: 'kick', label: 'Kick' },
      { value: 'seventv', label: '7TV' },
      ...createEmoteSets(source.emotes, 'all', '')
        .filter((set) => set.emotes.some(isSubscriberEmote))
        .map((set) => ({
          value: set.key,
          label: `${set.name.replace(/\s+Emotes$/iu, '')} · Subscribed`,
        })),
    ],
    [source.emotes],
  );
  const matches = useMemo(() => {
    const seen = new Set<string>();
    return source.emotes.filter((emote) => {
      const set = `${emote.provider}:${emote.scope}:${emote.setName}`;
      if (search.filter === 'subscriptions') {
        if (!isSubscriberEmote(emote)) return false;
      } else if (search.filter !== 'all' && emote.provider !== search.filter && set !== search.filter) return false;
      if (query && !emote.name.toLowerCase().includes(query)) return false;
      const key = `${emote.provider}:${emote.id}:${emote.name}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [source.emotes, search.filter, query]);

  return {
    ...source,
    query: search.query,
    filter: search.filter,
    filters,
    emotes: matches.slice(0, search.limit),
    hasMore: matches.length > search.limit,
    setQuery: (query: string): void => setSearch((current) => ({ ...current, query, limit: 80 })),
    setFilter: (filter: string): void => setSearch((current) => ({ ...current, filter, limit: 80 })),
    showMore: (): void => setSearch((current) => ({ ...current, limit: current.limit + 80 })),
  };
}
