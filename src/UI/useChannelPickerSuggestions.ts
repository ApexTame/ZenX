import { useEffect, useEffectEvent, useState } from 'react';
import { getChannelViewerCount } from '~/lib/Kick/getChannel';
import { searchChannels } from '~/lib/Kick/searchChannels';
import type { KickChannelSuggestion } from '~/lib/Kick/searchChannels';

interface SearchState {
  query: string;
  channels: KickChannelSuggestion[];
  status: 'ready' | 'loading' | 'error';
}

interface ViewerCount {
  value: number | null;
  fetchedAt: number;
}

const countFreshnessMs = 30_000;
const countCacheLimit = 64;

export function useChannelPickerSuggestions(query: string, expanded: boolean, excluded: readonly string[]) {
  const [search, setSearch] = useState<SearchState>({ query: '', channels: [], status: 'ready' });
  const [counts, setCounts] = useState(() => new Map<string, ViewerCount>());
  const readCounts = useEffectEvent(() => counts);

  useEffect(() => {
    if (!expanded) return;
    const request = new AbortController();
    const timer = window.setTimeout(() => {
      setSearch({ query, channels: [], status: 'loading' });
      void searchChannels(query, request.signal).then(
        (channels) => {
          if (!request.signal.aborted) setSearch({ query, channels, status: 'ready' });
        },
        () => {
          if (!request.signal.aborted) setSearch({ query, channels: [], status: 'error' });
        },
      );
    }, 200);
    return (): void => {
      window.clearTimeout(timer);
      request.abort();
    };
  }, [query, expanded]);

  const matchesQuery = search.query === query;
  const status = matchesQuery ? search.status : 'loading';
  const suggestions = matchesQuery
    ? search.channels.filter((channel) => !excluded.includes(channel.slug)).slice(0, 8)
    : [];
  const liveSlugs = expanded
    ? suggestions
        .filter((channel) => channel.isLive)
        .map((channel) => channel.slug)
        .join('\n')
    : '';

  useEffect(() => {
    if (!liveSlugs) return;
    const cached = readCounts();
    const now = Date.now();
    const slugs = liveSlugs.split('\n').filter((slug) => now - (cached.get(slug)?.fetchedAt ?? 0) >= countFreshnessMs);
    if (!slugs.length) return;

    const request = new AbortController();
    let index = 0;
    const load = async (): Promise<void> => {
      while (!request.signal.aborted && index < slugs.length) {
        const slug = slugs[index++]!;
        const value = await getChannelViewerCount(slug, request.signal).catch(() => null);
        if (request.signal.aborted) return;
        const fetchedAt = Date.now();
        setCounts((current) => {
          const updated = new Map(current);
          updated.delete(slug);
          updated.set(slug, { value, fetchedAt });
          if (updated.size > countCacheLimit) updated.delete(updated.keys().next().value!);
          return updated;
        });
      }
    };

    // Search results omit viewer counts. Load them without delaying the results or flooding Kick.
    void load();
    if (slugs.length > 1) void load();
    return (): void => request.abort();
  }, [liveSlugs]);

  return { suggestions, status, counts };
}
