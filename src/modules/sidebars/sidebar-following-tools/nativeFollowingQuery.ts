import { asRecord } from '~/common/objects';
import type { ReactFiber } from '~/composables/UseReactHook';
import { getFollowedChannels, readFollowedChannelsPage } from '~/lib/Kick/getChannel';
import type { FollowedChannel } from '~/types/channel';

const refreshInterval = 60_000;

interface NativeFollowingResult {
  data?: unknown;
  isSuccess?: boolean;
  isFetching?: boolean;
  isFetchingNextPage?: boolean;
  isError?: boolean;
  isFetchNextPageError?: boolean;
  hasNextPage?: boolean;
}

export interface NativeFollowingQuery {
  getCurrentQuery: () => { queryKey?: unknown };
  getCurrentResult: () => NativeFollowingResult;
  subscribe: (listener: (result: NativeFollowingResult) => void) => () => void;
  fetchNextPage: (options?: { cancelRefetch: boolean }) => Promise<unknown>;
  refetch: (options?: { cancelRefetch: boolean }) => Promise<unknown>;
}

export interface NativeFollowingSnapshot {
  channels: FollowedChannel[];
  detailed: ReadonlySet<string>;
  complete: boolean;
  error: boolean;
}

export function findNativeFollowingQuery(owner: ReactFiber): NativeFollowingQuery | null {
  for (let hook = owner.memoizedState; hook; hook = hook.next) {
    const candidate = asRecord(hook.memoizedState);
    if (
      typeof candidate?.getCurrentQuery !== 'function' ||
      typeof candidate.getCurrentResult !== 'function' ||
      typeof candidate.subscribe !== 'function' ||
      typeof candidate.fetchNextPage !== 'function' ||
      typeof candidate.refetch !== 'function'
    )
      continue;
    const observer = candidate as unknown as NativeFollowingQuery;
    const key = observer.getCurrentQuery().queryKey;
    if (Array.isArray(key) && key[0] === 'Channel' && key[1] === 'followedChannelsForSidebar') return observer;
  }
  return null;
}

function readFollowingResult(result: NativeFollowingResult) {
  const pages = asRecord(result.data)?.pages;
  const parsed = Array.isArray(pages) ? pages.map(readFollowedChannelsPage) : [];
  const valid = parsed.length > 0 && parsed.every((page) => page !== null);
  const channels = new Map<string, FollowedChannel>();
  parsed.forEach((page) =>
    page?.channels.forEach((channel) => channels.set(channel.channelSlug.toLowerCase(), channel)),
  );
  return {
    channels: [...channels.values()],
    valid,
    cursor: JSON.stringify(parsed.at(-1)?.nextCursor ?? null),
  };
}

export function watchNativeFollowingQuery(
  observer: NativeFollowingQuery,
  onChange: (snapshot: NativeFollowingSnapshot) => void,
): { load: () => void; stop: () => void } {
  const state = { stopped: false, requested: false, fetching: false, retry: false, error: false };
  const visited = new Set<string>();
  const controller = new AbortController();
  let result = observer.getCurrentResult();
  let parsed = readFollowingResult(result);
  let overview: FollowedChannel[] | null = null;
  let loadingOverview = false;
  let channels = parsed.channels;
  let detailed = new Set(channels.map((channel) => channel.channelSlug));
  let snapshot: NativeFollowingSnapshot | null = null;
  let refreshTimer: number | undefined;
  let refreshed = Date.now();

  const merge = (): void => {
    detailed = new Set(parsed.channels.map((channel) => channel.channelSlug));
    if (parsed.valid && result.isSuccess && !result.hasNextPage) overview = null;
    if (!overview) {
      channels = parsed.channels;
      return;
    }
    const combined = new Map(overview.map((channel) => [channel.channelSlug, channel]));
    parsed.channels.forEach((channel) => combined.set(channel.channelSlug, channel));
    channels = [...combined.values()];
  };

  const read = (): NativeFollowingResult => {
    const next = observer.getCurrentResult();
    const changed = next.data !== result.data;
    const statusChanged = next.isSuccess !== result.isSuccess || next.hasNextPage !== result.hasNextPage;
    if (changed) parsed = readFollowingResult(next);
    result = next;
    if (changed || statusChanged) merge();
    return result;
  };

  const publish = (): void => {
    if (state.stopped) return;
    const result = read();
    const next = {
      channels,
      detailed,
      complete: overview !== null || (parsed.valid && result.isSuccess === true && result.hasNextPage !== true),
      error: state.error || result.isError === true || result.isFetchNextPageError === true,
    };
    if (snapshot?.channels === next.channels && snapshot.complete === next.complete && snapshot.error === next.error)
      return;
    snapshot = next;
    onChange(next);
  };

  const advance = async (refresh = false): Promise<void> => {
    if (state.stopped || !state.requested || state.fetching) return;
    const result = read();
    if (result.isFetching || result.isFetchingNextPage) return;
    const failed = result.isError === true || result.isFetchNextPageError === true;
    if (failed && !state.retry) {
      state.requested = false;
      publish();
      return;
    }
    if (!refresh && !failed && parsed.valid && result.isSuccess && !result.hasNextPage) {
      visited.clear();
      publish();
      return;
    }
    if (!refresh && !failed && result.isSuccess && !parsed.valid) {
      state.error = true;
      state.requested = false;
      publish();
      return;
    }
    const nextPage = !refresh && result.hasNextPage === true && parsed.valid;
    const progress = nextPage ? `next:${parsed.cursor}` : 'refetch';
    if (visited.has(progress)) {
      state.error = true;
      state.requested = false;
      publish();
      return;
    }
    visited.add(progress);
    state.fetching = true;
    state.retry = false;
    publish();
    try {
      if (nextPage) await observer.fetchNextPage({ cancelRefetch: false });
      else await observer.refetch({ cancelRefetch: false });
    } catch {
      state.error = true;
      state.requested = false;
    } finally {
      state.fetching = false;
      if (!state.stopped) {
        publish();
        void advance();
      }
    }
  };

  const scheduleRefresh = (): void => {
    window.clearInterval(refreshTimer);
    refreshTimer = window.setInterval(refresh, refreshInterval);
  };
  const refresh = (): void => {
    if (
      state.stopped ||
      document.hidden ||
      !navigator.onLine ||
      state.fetching ||
      Date.now() - refreshed < refreshInterval
    )
      return;
    refreshed = Date.now();
    scheduleRefresh();
    if (observer.getCurrentResult().isFetching) return;
    state.requested = true;
    state.retry = true;
    state.error = false;
    visited.clear();
    void advance(true);
  };

  const unsubscribe = observer.subscribe(() => {
    publish();
    void advance();
  });
  publish();

  return {
    load: (): void => {
      if (state.stopped || state.requested) return;
      if (refreshTimer === undefined) {
        refreshed = Date.now();
        scheduleRefresh();
        document.addEventListener('visibilitychange', refresh, { signal: controller.signal });
        window.addEventListener('online', refresh, { signal: controller.signal });
      }
      state.requested = true;
      state.retry = true;
      state.error = false;
      visited.clear();
      if (!overview && !loadingOverview && !snapshot?.complete) {
        loadingOverview = true;
        // The larger native pages omit tooltip details. Keep filling those through Kick's sidebar query.
        void getFollowedChannels(controller.signal, { overview: true })
          .then((loaded) => {
            if (state.stopped) return;
            overview = loaded;
            merge();
            publish();
          })
          .catch(() => undefined)
          .finally(() => {
            loadingOverview = false;
          });
      }
      void advance();
    },
    stop: (): void => {
      state.stopped = true;
      state.requested = false;
      window.clearInterval(refreshTimer);
      controller.abort();
      unsubscribe();
    },
  };
}
