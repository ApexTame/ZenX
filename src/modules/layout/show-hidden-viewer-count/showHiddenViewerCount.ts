import { asRecord } from '~/common/objects';
import { findReactComponent, watchReactComponents } from '~/composables/UseReactHook';

const hiddenViewerFlagKeys = ['showViewCount', 'show_view_count'] as const;
const viewerCountKeys = ['viewerCount', 'viewer_count', 'viewers', 'count'] as const;
const maxTraversalDepth = 12;
const maxVisitedNodes = 8_000;

interface QueryState {
  data: unknown;
  dataUpdatedAt?: number;
}

interface KickQuery {
  queryKey: readonly unknown[];
  state: QueryState;
  setData?: (data: unknown, options?: { updatedAt?: number }) => unknown;
}

interface KickQueryCacheEvent {
  type: string;
  query?: KickQuery;
}

interface KickQueryCache {
  getAll: () => KickQuery[];
  subscribe: (listener: (event: KickQueryCacheEvent) => void) => () => void;
}

interface KickQueryClient {
  getQueryCache: () => KickQueryCache;
  setQueryData: (queryKey: readonly unknown[], data: unknown, options?: { updatedAt?: number }) => unknown;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasNumericViewerCount(record: Record<string, unknown>): boolean {
  return viewerCountKeys.some((key) => {
    const count = record[key];
    return typeof count === 'number' && Number.isFinite(count) && count >= 0;
  });
}

export function revealHiddenViewerCounts(value: unknown): unknown {
  const visiting = new WeakSet<object>();
  const resolved = new WeakMap<object, unknown>();
  let visitedNodes = 0;

  const visit = (current: unknown, depth: number): unknown => {
    if (
      depth > maxTraversalDepth ||
      visitedNodes >= maxVisitedNodes ||
      typeof current !== 'object' ||
      current === null
    ) {
      return current;
    }
    if (resolved.has(current)) return resolved.get(current);
    if (visiting.has(current)) return current;
    visitedNodes += 1;

    if (Array.isArray(current)) {
      visiting.add(current);
      let next: unknown[] | null = null;
      for (let index = 0; index < current.length; index += 1) {
        const item: unknown = current[index];
        const updated = visit(item, depth + 1);
        if (updated !== item) {
          next ??= current.slice();
          next[index] = updated;
        }
        if (visitedNodes >= maxVisitedNodes) break;
      }
      visiting.delete(current);
      const output = next ?? current;
      resolved.set(current, output);
      return output;
    }

    if (!isPlainObject(current)) return current;

    visiting.add(current);
    const canReveal = hasNumericViewerCount(current);
    let next: Record<string, unknown> | null = null;

    for (const [key, entry] of Object.entries(current)) {
      const updated =
        canReveal && (key === hiddenViewerFlagKeys[0] || key === hiddenViewerFlagKeys[1]) && entry === false
          ? true
          : visit(entry, depth + 1);
      if (updated !== entry) {
        next ??= { ...current };
        next[key] = updated;
      }
      if (visitedNodes >= maxVisitedNodes) break;
    }

    visiting.delete(current);
    const output = next ?? current;
    resolved.set(current, output);
    return output;
  };

  return visit(value, 0);
}

function asQueryClient(value: unknown): KickQueryClient | null {
  const record = asRecord(value);
  if (!record || typeof record.getQueryCache !== 'function' || typeof record.setQueryData !== 'function') {
    return null;
  }
  const cache = asRecord((record.getQueryCache as () => unknown)());
  if (!cache || typeof cache.getAll !== 'function' || typeof cache.subscribe !== 'function') {
    return null;
  }
  return record as unknown as KickQueryClient;
}

function attachQueryClient(client: KickQueryClient): () => void {
  const cache = client.getQueryCache();
  const originals = new Map<KickQuery, { patched: unknown; original: unknown }>();
  let syncing = false;

  const writeQuery = (query: KickQuery, data: unknown): void => {
    const options =
      typeof query.state.dataUpdatedAt === 'number' ? { updatedAt: query.state.dataUpdatedAt } : undefined;
    syncing = true;
    try {
      if (typeof query.setData === 'function') query.setData(data, options);
      else client.setQueryData(query.queryKey, data, options);
    } finally {
      syncing = false;
    }
  };

  const reveal = (query: KickQuery): void => {
    const data = query.state.data;
    if (data === undefined || data === null) {
      originals.delete(query);
      return;
    }
    if (originals.get(query)?.patched === data) return;
    const next = revealHiddenViewerCounts(data);
    if (next === data) {
      originals.delete(query);
      return;
    }
    writeQuery(query, next);
    // TanStack Query's structural sharing may store a different reference than `next`.
    originals.set(query, { patched: query.state.data, original: data });
  };

  for (const query of cache.getAll()) reveal(query);

  const unsubscribe = cache.subscribe((event) => {
    if (syncing || !event.query) return;
    if (event.type === 'removed') {
      originals.delete(event.query);
      return;
    }
    if (event.type === 'added' || event.type === 'updated') reveal(event.query);
  });

  return (): void => {
    unsubscribe();
    for (const [query, entry] of originals) {
      if (query.state.data === entry.patched) writeQuery(query, entry.original);
    }
    originals.clear();
  };
}

export function showHiddenViewerCount(): () => void {
  const clients = new WeakMap<KickQueryClient, { users: number; dispose: () => void }>();

  const retain = (client: KickQueryClient): (() => void) => {
    let entry = clients.get(client);
    if (!entry) {
      entry = { users: 0, dispose: attachQueryClient(client) };
      clients.set(client, entry);
    }
    entry.users += 1;
    let released = false;
    return (): void => {
      if (released) return;
      released = true;
      entry.users -= 1;
      if (entry.users > 0) return;
      clients.delete(client);
      entry.dispose();
    };
  };

  // Attach immediately when re-enabled on a hydrated page without waiting for the next watcher scan.
  const initialClient = asQueryClient(
    findReactComponent<Record<string, unknown>>(
      (fiber) =>
        typeof fiber.type === 'object' &&
        fiber.type !== null &&
        fiber.memoizedProps?.value != null &&
        asQueryClient(fiber.memoizedProps.value) !== null,
    )?.memoizedProps?.value,
  );
  const releaseInitial = initialClient ? retain(initialClient) : null;

  const stopWatching = watchReactComponents<Record<string, unknown>, KickQueryClient>({
    filter: 'provider',
    identify: (fiber) => {
      const client = asQueryClient(fiber.memoizedProps?.value);
      return client ? { key: 'kick-query-client', data: client } : null;
    },
    hook: (_fiber, client) => retain(client),
  });

  return (): void => {
    stopWatching();
    releaseInitial?.();
  };
}
