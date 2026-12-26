import { useEffect, useMemo, useState } from 'react';
import { getChannelViewerCount } from '~/lib/Kick/getChannel';
import { searchChannels } from '~/lib/Kick/searchChannels';
import type { KickChannelSuggestion } from '~/lib/Kick/searchChannels';

interface CacheEntry<Value> {
  value: Value;
  fetchedAt: number;
}

interface SearchRequest {
  query: string;
  cached: KickChannelSuggestion[] | undefined;
}

interface SearchResult {
  request: SearchRequest;
  channels: KickChannelSuggestion[];
  status: 'ready' | 'error';
}

const cacheTtlMs = 30_000;
const searchCache = new Map<string, CacheEntry<KickChannelSuggestion[]>>();
const viewerCountCache = new Map<string, CacheEntry<number | null>>();

function peekCache<Value>(cache: Map<string, CacheEntry<Value>>, key: string): CacheEntry<Value> | undefined {
  const entry = cache.get(key);
  return entry && Date.now() - entry.fetchedAt < cacheTtlMs ? entry : undefined;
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
  const [result, setResult] = useState<SearchResult>();
  const [countRevision, setCountRevision] = useState(0);
  // Keep the active result stable across cache expiry. Reopening or changing the query checks freshness again.
  const request = useMemo(
    () => (expanded && query ? { query, cached: peekCache(searchCache, query)?.value } : null),
    [expanded, query],
  );

  useEffect(() => {
    if (!request) return;
    const { query, cached } = request;
    if (cached) {
      const entry = searchCache.get(query);
      if (entry) {
        searchCache.delete(query);
        searchCache.set(query, entry);
      }
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchChannels(query, controller.signal).then(
        (channels) => {
          if (controller.signal.aborted) return;
          setCache(searchCache, query, channels, 32);
          setResult({ request, channels, status: 'ready' });
        },
        () => {
          if (!controller.signal.aborted) setResult({ request, channels: [], status: 'error' });
        },
      );
    }, 180);

    return (): void => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [request]);

  const current = result?.request === request ? result : undefined;
  const channels = request?.cached ?? current?.channels;
  const excludedSet = useMemo(() => new Set(excluded), [excluded]);

  const suggestions = useMemo(
    () => channels?.filter((channel) => !excludedSet.has(channel.slug)).slice(0, 8) ?? [],
    [channels, excludedSet],
  );

  const status = !request ? 'idle' : request.cached ? 'ready' : (current?.status ?? 'loading');
  const updating = status === 'loading';

  const liveSlugs = useMemo(
    () =>
      suggestions
        .filter((channel) => channel.isLive)
        .map((channel) => channel.slug)
        .join(','),
    [suggestions],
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

  const { counts, nextExpiry } = useMemo(() => {
    const counts = new Map<string, number | null>();
    let nextExpiry = Infinity;
    for (const channel of suggestions) {
      if (!channel.isLive) continue;
      const cached = peekCache(viewerCountCache, channel.slug);
      if (!cached) continue;
      counts.set(channel.slug, cached.value);
      nextExpiry = Math.min(nextExpiry, cached.fetchedAt + cacheTtlMs);
    }
    return { counts, nextExpiry };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestions, countRevision]);

  useEffect(() => {
    if (!Number.isFinite(nextExpiry)) return;
    const timer = window.setTimeout(() => setCountRevision((revision) => revision + 1), nextExpiry - Date.now());
    return () => window.clearTimeout(timer);
  }, [nextExpiry]);

  return { suggestions, status, updating, counts } as const;
}
