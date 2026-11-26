import { useEffect, useMemo, useState } from 'react';
import { getChannelViewerCount } from '~/lib/Kick/getChannel';
import { searchChannels } from '~/lib/Kick/searchChannels';
import type { KickChannelSuggestion } from '~/lib/Kick/searchChannels';

interface CacheEntry<Value> {
  value: Value;
  fetchedAt: number;
}

interface SearchState {
  query: string;
  channels: KickChannelSuggestion[];
  status: 'idle' | 'loading' | 'ready' | 'error';
}

const cacheTtlMs = 30_000;
const searchCache = new Map<string, CacheEntry<KickChannelSuggestion[]>>();
const viewerCountCache = new Map<string, CacheEntry<number | null>>();

function peekCache<Value>(cache: Map<string, CacheEntry<Value>>, key: string): Value | undefined {
  const entry = cache.get(key);
  return entry && Date.now() - entry.fetchedAt < cacheTtlMs ? entry.value : undefined;
}

function touchCache<Value>(cache: Map<string, CacheEntry<Value>>, key: string): Value | undefined {
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (Date.now() - entry.fetchedAt >= cacheTtlMs) {
    cache.delete(key);
    return undefined;
  }
  cache.delete(key);
  cache.set(key, entry);
  return entry.value;
}

function setCache<Value>(cache: Map<string, CacheEntry<Value>>, key: string, value: Value, limit: number): void {
  cache.delete(key);
  cache.set(key, { value, fetchedAt: Date.now() });
  if (cache.size > limit) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

export function useChannelSuggestions(rawQuery: string, expanded: boolean, excluded: readonly string[]) {
  const query = rawQuery.trim().toLowerCase();
  const [search, setSearch] = useState<SearchState>({ query: '', channels: [], status: 'idle' });
  const [countRevision, setCountRevision] = useState(0);

  useEffect(() => {
    if (!expanded || !query || touchCache(searchCache, query)) return;

    const request = new AbortController();
    const timer = window.setTimeout(() => {
      setSearch((current) => ({ ...current, status: 'loading' }));
      searchChannels(query, request.signal).then(
        (channels) => {
          if (request.signal.aborted) return;
          setCache(searchCache, query, channels, 32);
          setSearch({ query, channels, status: 'ready' });
        },
        () => {
          if (!request.signal.aborted) setSearch({ query, channels: [], status: 'error' });
        },
      );
    }, 180);

    return (): void => {
      window.clearTimeout(timer);
      request.abort();
    };
  }, [query, expanded]);

  const cachedChannels = expanded && query ? peekCache(searchCache, query) : undefined;
  const excludedSet = useMemo(() => new Set(excluded), [excluded]);

  const suggestions = useMemo(() => {
    if (!expanded || !query) return [];
    const source = cachedChannels ?? search.channels;
    return source.filter((channel) => !excludedSet.has(channel.slug)).slice(0, 8);
  }, [expanded, query, cachedChannels, search.channels, excludedSet]);

  const isCurrent = !query || cachedChannels !== undefined || search.query === query;
  const status: SearchState['status'] =
    !expanded || !query ? 'idle' : cachedChannels !== undefined ? 'ready' : isCurrent ? search.status : 'loading';
  const updating =
    expanded && Boolean(query) && cachedChannels === undefined && (!isCurrent || search.status === 'loading');

  const liveSlugs = useMemo(
    () =>
      expanded && isCurrent
        ? suggestions
            .filter((channel) => channel.isLive)
            .map((channel) => channel.slug)
            .join(',')
        : '',
    [expanded, isCurrent, suggestions],
  );

  useEffect(() => {
    if (!liveSlugs) return;
    const pending = liveSlugs.split(',').filter((slug) => peekCache(viewerCountCache, slug) === undefined);
    if (!pending.length) return;

    const request = new AbortController();
    let cursor = 0;

    const worker = async (): Promise<void> => {
      while (!request.signal.aborted && cursor < pending.length) {
        const slug = pending[cursor++]!;
        const value = await getChannelViewerCount(slug, request.signal).catch(() => null);
        if (request.signal.aborted) return;
        setCache(viewerCountCache, slug, value, 64);
        setCountRevision((revision) => revision + 1);
      }
    };

    // Search results omit viewer counts; load up to two concurrently without delaying suggestions.
    worker();
    if (pending.length > 1) worker();

    return (): void => request.abort();
  }, [liveSlugs]);

  const counts = useMemo(() => {
    const next = new Map<string, number | null>();
    if (!expanded) return next;
    for (const channel of suggestions) {
      if (!channel.isLive) continue;
      const cached = viewerCountCache.get(channel.slug);
      if (cached) next.set(channel.slug, cached.value);
    }
    return next;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded, suggestions, countRevision]);

  return { suggestions, status, updating, counts };
}
