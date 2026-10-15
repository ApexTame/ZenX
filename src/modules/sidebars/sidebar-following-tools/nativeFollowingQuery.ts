import { asRecord } from '~/common/objects';
import type { ReactFiber } from '~/composables/UseReactHook';
import { readFollowedChannelsPage } from '~/lib/Kick/getChannel';
import type { FollowedChannel } from '~/types/channel';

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

  const publish = (): void => {
    if (state.stopped) return;
    const result = observer.getCurrentResult();
    const parsed = readFollowingResult(result);
    onChange({
      channels: parsed.channels,
      complete: parsed.valid && result.isSuccess === true && result.hasNextPage !== true,
      error: state.error || result.isError === true || result.isFetchNextPageError === true,
    });
  };

  const advance = async (): Promise<void> => {
    if (state.stopped || !state.requested || state.fetching) return;
    const result = observer.getCurrentResult();
    if (result.isFetching || result.isFetchingNextPage) return;
    const parsed = readFollowingResult(result);
    const failed = result.isError === true || result.isFetchNextPageError === true;
    if (failed && !state.retry) {
      state.requested = false;
      publish();
      return;
    }
    if (!failed && parsed.valid && result.isSuccess && !result.hasNextPage) {
      visited.clear();
      publish();
      return;
    }
    if (!failed && result.isSuccess && !parsed.valid) {
      state.error = true;
      state.requested = false;
      publish();
      return;
    }
    const nextPage = result.hasNextPage === true && parsed.valid;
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

  const unsubscribe = observer.subscribe(() => {
    publish();
    void advance();
  });
  publish();

  return {
    load: (): void => {
      if (state.stopped || state.requested) return;
      state.requested = true;
      state.retry = true;
      state.error = false;
      visited.clear();
      void advance();
    },
    stop: (): void => {
      state.stopped = true;
      state.requested = false;
      unsubscribe();
    },
  };
}
