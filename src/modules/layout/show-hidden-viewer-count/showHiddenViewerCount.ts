import { asRecord, isPlainObject } from '~/common/objects';
import { watchQueryClients } from '~/modules/layout/kickQueries';
import type { KickQuery, KickQueryClient } from '~/modules/layout/kickQueries';

const hiddenViewerFlagKeys = ['showViewCount', 'show_view_count'] as const;
const viewerCountKeys = ['viewerCount', 'viewer_count', 'viewers', 'count'] as const;
const maxTraversalDepth = 12;
const maxVisitedNodes = 8_000;

interface ViewerBackup {
  patched: unknown;
  original: unknown;
}

interface ViewerQueryClient extends KickQueryClient {
  setQueryData: (queryKey: readonly unknown[], data: unknown, options?: { updatedAt?: number }) => unknown;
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

function attachQueryClient(client: ViewerQueryClient): () => void {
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
  return watchQueryClients(['getQueryCache', 'setQueryData'], attachQueryClient);
}
