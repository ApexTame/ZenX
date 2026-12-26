import { asRecord } from '~/common/objects';
import { findFiberParent, findReactComponent, watchReactComponents } from '~/composables/UseReactHook';
import { createObjectId } from '~/composables/usePlayerHost';
import {
  createStreamStartTimeIndex,
  extractDirectStartTime,
  formatUptime,
  normalizeCardHref,
  normalizeChannelSlug,
  toStreamIdentifier,
} from '~/modules/layout/stream-card-uptime/StreamCardUptime';
import type { ReactFiber } from '~/composables/UseReactHook';
import type { StreamCardIdentity } from '~/modules/layout/stream-card-uptime/StreamCardUptime';

interface QueryState {
  data: unknown;
  dataUpdatedAt?: number;
}

interface KickQuery {
  queryKey: readonly unknown[];
  state: QueryState;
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
}

interface ThumbnailCardMatch {
  host: HTMLElement;
  identity: StreamCardIdentity;
}

interface MountedBadge {
  host: HTMLElement;
  badge: HTMLElement;
  identity: StreamCardIdentity;
}

const MaxOwnerDepth = 16;
const RefreshIntervalMs = 60_000;

function asQueryClient(value: unknown): KickQueryClient | null {
  const record = asRecord(value);
  if (!record || typeof record.getQueryCache !== 'function') return null;
  const cache = asRecord((record.getQueryCache as () => unknown)());
  if (!cache || typeof cache.getAll !== 'function' || typeof cache.subscribe !== 'function') return null;
  return record as unknown as KickQueryClient;
}

function getCardLivestream(fiber: ReactFiber): Record<string, unknown> | null {
  const livestream = asRecord(asRecord(fiber.memoizedProps)?.livestream);
  if (!livestream) return null;
  return normalizeChannelSlug(asRecord(livestream.channel)?.slug) ? livestream : null;
}

function identifyThumbnailCard(fiber: ReactFiber): { key: string; data: ThumbnailCardMatch } | null {
  if (fiber.type !== 'a' || !(fiber.stateNode instanceof HTMLElement)) return null;
  const props = asRecord(fiber.memoizedProps);
  if (props?.['data-testid'] !== 'media-card-thumbnail') return null;

  const owner = findFiberParent(fiber.return, (parent) => getCardLivestream(parent) !== null, MaxOwnerDepth);
  if (!owner) return null;

  const livestream = getCardLivestream(owner);
  const channel = asRecord(livestream?.channel);
  const channelSlug = normalizeChannelSlug(channel?.slug);
  if (!livestream || !channelSlug) return null;

  // Guard against matching VOD or clip thumbnails if an ancestor ever carries a channel livestream prop.
  const href = normalizeCardHref(props.href);
  if (href !== `/${channelSlug}`) return null;

  const streamId = toStreamIdentifier(livestream.id);
  const channelId = toStreamIdentifier(channel?.id ?? livestream.channel_id ?? livestream.channelId);
  const directStartedAt =
    extractDirectStartTime(livestream) ??
    extractDirectStartTime(asRecord(asRecord(owner.return?.memoizedProps)?.livestream));

  return {
    key: `${streamId ?? ''}:${channelId ?? ''}:${channelSlug}:${directStartedAt ?? ''}`,
    data: {
      host: fiber.stateNode,
      identity: { streamId, channelId, channelSlug, directStartedAt },
    },
  };
}

export function mountStreamCardUptime(): () => void {
  const startTimes = createStreamStartTimeIndex();
  const badges = new Set<MountedBadge>();
  const clients = new WeakMap<KickQueryClient, { users: number; dispose: () => void }>();
  const indexedQueries = new WeakMap<KickQuery, unknown>();
  let timer = 0;

  const updateBadge = (entry: MountedBadge, now: number): void => {
    const startedAt = startTimes.resolve(entry.identity);
    if (startedAt === null) {
      if (entry.badge.isConnected) entry.badge.remove();
      return;
    }
    const label = formatUptime(startedAt, now);
    if (entry.badge.textContent !== label) {
      entry.badge.textContent = label;
      entry.badge.title = `Live for ${label}`;
    }
    if (entry.badge.parentElement !== entry.host) {
      entry.host.append(entry.badge);
    }
  };

  const refreshAllBadges = (): void => {
    const now = Date.now();
    badges.forEach((entry) => updateBadge(entry, now));
  };

  const syncTimer = (): void => {
    if (badges.size && !timer) {
      timer = window.setInterval(refreshAllBadges, RefreshIntervalMs);
    } else if (!badges.size && timer) {
      window.clearInterval(timer);
      timer = 0;
    }
  };

  const onVisibilityChange = (): void => {
    if (!document.hidden && badges.size) refreshAllBadges();
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  const removeQuery = (query: KickQuery): boolean => {
    indexedQueries.delete(query);
    return startTimes.removeQuery(query);
  };

  const ingestQuery = (query: KickQuery): boolean => {
    const data = query.state.data;
    if (data === undefined || data === null) return removeQuery(query);
    if (indexedQueries.get(query) === data) return false;
    indexedQueries.set(query, data);
    const now = Date.now();
    const updatedAt = typeof query.state.dataUpdatedAt === 'number' ? query.state.dataUpdatedAt : now;
    return startTimes.indexQuery(query.queryKey, data, updatedAt, now, query);
  };

  const attachQueryClient = (client: KickQueryClient): (() => void) => {
    const cache = client.getQueryCache();
    let changed = false;
    for (const query of cache.getAll()) {
      if (ingestQuery(query)) changed = true;
    }
    if (changed) refreshAllBadges();

    const unsubscribe = cache.subscribe((event) => {
      if (!event.query) return;
      if (event.type === 'removed') {
        if (removeQuery(event.query)) refreshAllBadges();
        return;
      }
      if ((event.type === 'added' || event.type === 'updated') && ingestQuery(event.query)) {
        refreshAllBadges();
      }
    });
    return (): void => {
      unsubscribe();
      let removed = false;
      for (const query of cache.getAll()) {
        if (removeQuery(query)) removed = true;
      }
      if (removed) refreshAllBadges();
    };
  };

  const retainClient = (client: KickQueryClient): (() => void) => {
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

  // Attach immediately when enabled on an already-hydrated page so initial badges resolve on the first scan.
  const initialClient = asQueryClient(
    findReactComponent<Record<string, unknown>>(
      (fiber) =>
        typeof fiber.type === 'object' &&
        fiber.type !== null &&
        fiber.memoizedProps?.value != null &&
        asQueryClient(fiber.memoizedProps.value) !== null,
    )?.memoizedProps?.value,
  );
  let releaseInitialClient = initialClient ? retainClient(initialClient) : null;
  const clientId = createObjectId();

  const stopClients = watchReactComponents<Record<string, unknown>, KickQueryClient>({
    filter: 'provider',
    identify: (fiber) => {
      const client = asQueryClient(fiber.memoizedProps?.value);
      return client ? { key: String(clientId(client)), data: client } : null;
    },
    hook: (_fiber, client) => retainClient(client),
    afterSync: () => {
      releaseInitialClient?.();
      releaseInitialClient = null;
    },
  });

  const stopCards = watchReactComponents<Record<string, unknown>, ThumbnailCardMatch>({
    filter: 'host',
    hostTestId: 'media-card-thumbnail',
    identify: identifyThumbnailCard,
    hook: (_fiber, { host, identity }) => {
      // Custom zenx-* tag name lets UseReactHook's MutationObserver ignore our own mount/unmount mutations.
      const badge = document.createElement('zenx-stream-card-uptime');
      badge.className = 'zenx-stream-card-uptime';
      const entry: MountedBadge = { host, badge, identity };
      badges.add(entry);
      updateBadge(entry, Date.now());
      syncTimer();

      return (): void => {
        badges.delete(entry);
        badge.remove();
        syncTimer();
      };
    },
  });

  return (): void => {
    stopCards();
    stopClients();
    releaseInitialClient?.();
    document.removeEventListener('visibilitychange', onVisibilityChange);
    if (timer) {
      window.clearInterval(timer);
      timer = 0;
    }
    badges.forEach((entry) => entry.badge.remove());
    badges.clear();
    startTimes.clear();
  };
}
