import { asRecord } from '~/common/objects';
import { findReactComponent, watchReactComponents } from '~/composables/UseReactHook';
import { createObjectId } from '~/composables/usePlayerHost';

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
  action?: { type: string; manual?: boolean };
}

interface ViewerBackup {
  patched: unknown;
  original: unknown;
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

function copiedViewerRecord(
  current: Record<string, unknown>,
  previous: Record<string, unknown>,
  manual: boolean,
): boolean {
  if (current === previous) return true;
  if (manual) {
    for (const key of [
      'livestreamId',
      'livestream_id',
      'streamId',
      'stream_id',
      'id',
      'channelId',
      'channel_id',
      'slug',
    ]) {
      if (previous[key] != null || current[key] != null) return previous[key] === current[key];
    }
  }
  // Without a known client-side edit and an ID, only carry a patch across a count-only update.
  const keys = Object.keys(previous);
  return (
    viewerCountKeys.some((key) => previous[key] !== current[key]) &&
    keys.length === Object.keys(current).length &&
    keys.every((key) => viewerCountKeys.some((count) => key === count) || previous[key] === current[key])
  );
}

function mapViewerFlags(value: unknown, restore?: ViewerBackup, manual = false): unknown {
  const visiting = new WeakSet<object>();
  const resolved = new WeakMap<object, unknown>();
  let visitedNodes = 0;

  const visit = (current: unknown, depth: number, patched?: unknown, original?: unknown): unknown => {
    if (restore && patched === original) return current;
    if (restore && current === patched) return original;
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
        const updated = visit(
          item,
          depth + 1,
          Array.isArray(patched) ? patched[index] : undefined,
          Array.isArray(original) ? original[index] : undefined,
        );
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
    const previous = asRecord(patched);
    const source = asRecord(original);
    const canReveal = hasNumericViewerCount(current);
    let next: Record<string, unknown> | null = null;

    for (const [key, entry] of Object.entries(current)) {
      let updated = entry;
      if (canReveal && (key === hiddenViewerFlagKeys[0] || key === hiddenViewerFlagKeys[1])) {
        if (!restore && entry === false) updated = true;
        if (
          entry === true &&
          source?.[key] === false &&
          previous?.[key] === true &&
          copiedViewerRecord(current, previous, manual)
        ) {
          updated = false;
        }
      } else {
        updated = visit(entry, depth + 1, previous?.[key], source?.[key]);
      }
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

  return visit(value, 0, restore?.patched, restore?.original);
}

export function revealHiddenViewerCounts(value: unknown): unknown {
  return mapViewerFlags(value);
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
  const originals = new Map<KickQuery, ViewerBackup>();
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

  const reveal = (query: KickQuery, manual = false): void => {
    const data = query.state.data;
    if (data === undefined || data === null) {
      originals.delete(query);
      return;
    }
    const previous = originals.get(query);
    if (previous?.patched === data) return;
    const original = previous ? mapViewerFlags(data, previous, manual) : data;
    const next = revealHiddenViewerCounts(data);
    if (next === data && original === data) {
      originals.delete(query);
      return;
    }
    if (next !== data) writeQuery(query, next);
    // TanStack Query's structural sharing may store a different reference than `next`.
    originals.set(query, { patched: query.state.data, original });
  };

  for (const query of cache.getAll()) reveal(query);

  const unsubscribe = cache.subscribe((event) => {
    if (syncing || !event.query) return;
    if (event.type === 'removed') {
      originals.delete(event.query);
      return;
    }
    // A server response is authoritative even if structural sharing kept the patched reference.
    if (event.action?.type === 'success' && !event.action.manual) originals.delete(event.query);
    if (event.type === 'added' || event.type === 'updated') reveal(event.query, event.action?.manual);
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
  let releaseInitial = initialClient ? retain(initialClient) : null;
  const clientId = createObjectId();

  const stopWatching = watchReactComponents<Record<string, unknown>, KickQueryClient>({
    filter: 'provider',
    identify: (fiber) => {
      const client = asQueryClient(fiber.memoizedProps?.value);
      return client ? { key: String(clientId(client)), data: client } : null;
    },
    hook: (_fiber, client) => retain(client),
    afterSync: () => {
      releaseInitial?.();
      releaseInitial = null;
    },
  });

  return (): void => {
    stopWatching();
    releaseInitial?.();
  };
}
