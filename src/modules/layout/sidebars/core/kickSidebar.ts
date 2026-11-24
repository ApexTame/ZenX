import { createElement, isValidElement } from 'react';
import type { ElementType, ReactElement, ReactNode } from 'react';
import { asRecord } from '~/common/objects';
import { findFiberParent, findReactComponent } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import { getFollowedChannels, readFollowedChannelsPage } from '~/lib/Kick/getChannel';
import type { FollowedChannel } from '~/types/channel';

const RefreshIntervalMs = 60_000;

export type NativeSidebarElement = ReactElement<Record<string, unknown>>;

export interface NativeSidebarRows {
  online: NativeSidebarElement | null;
  offline: NativeSidebarElement | null;
  link: NativeSidebarElement | null;
}

export interface NativeFollowing {
  fiber: ReactFiber;
  owner: ReactFiber;
  heading: NativeSidebarElement;
  rowLimit: () => number;
  setRowLimit: (limit: number) => void;
  refresh: (onMounted: (restore: () => void) => void) => void;
}

export interface NativeSidebar extends NativeFollowing {
  rows: NativeSidebarRows;
}

export interface NativeSidebarStore {
  getState: () => { state: string; toggleSidebar: () => void };
  subscribe: (listener: () => void) => () => void;
}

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

interface RowLimitQueue {
  dispatch: (update: number | ((current: number) => number)) => void;
  lastRenderedState?: number;
}

function readRowLimitState(owner: ReactFiber): { count: number; queue: RowLimitQueue } | null {
  for (let hook = owner.memoizedState; hook; hook = hook.next) {
    const queue = Reflect.get(hook, 'queue') as RowLimitQueue | undefined;
    if (typeof hook.memoizedState === 'number' && typeof queue?.dispatch === 'function') {
      return { count: queue.lastRenderedState ?? hook.memoizedState, queue };
    }
  }
  return null;
}

function cloneFiberElement(fiber: ReactFiber | null | undefined): NativeSidebarElement | null {
  return fiber?.memoizedProps
    ? (createElement(fiber.elementType as ElementType, fiber.memoizedProps) as NativeSidebarElement)
    : null;
}

export function isNativeOnlineRow(fiber: ReactFiber<Record<string, unknown>>): boolean {
  return (
    typeof fiber.type === 'function' &&
    typeof fiber.memoizedProps?.slug === 'string' &&
    typeof fiber.memoizedProps.viewerCount === 'number' &&
    typeof fiber.memoizedProps.sectionName === 'string'
  );
}

export function hasNativeSidebarRow(rows: NativeSidebarRows): boolean {
  return Boolean(rows.online || rows.offline || rows.link);
}

export function hasAllNativeSidebarRows(rows: NativeSidebarRows | null | undefined): boolean {
  return Boolean(rows?.online && rows.offline && rows.link);
}

export function mergeNativeSidebarRows(
  current: NativeSidebarRows,
  incoming: Partial<NativeSidebarRows> | null | undefined,
): NativeSidebarRows {
  if (!incoming) return current;
  return {
    online: incoming.online ?? current.online,
    offline: incoming.offline ?? current.offline,
    link: incoming.link ?? current.link,
  };
}

export function readSidebarChannel(props: Record<string, unknown>): FollowedChannel | null {
  if (typeof props.slug !== 'string' || typeof props.username !== 'string') return null;
  if (!props.sectionName && props.gaEvent !== 'click_sidebar_offline_channel') return null;
  return {
    channelId:
      typeof props.channelId === 'number' && Number.isSafeInteger(props.channelId) && props.channelId > 0
        ? props.channelId
        : undefined,
    channelSlug: props.slug.toLowerCase(),
    username: props.username,
    profilePicture: typeof props.profilePicture === 'string' ? props.profilePicture : '',
    categoryName: typeof props.categoryName === 'string' ? props.categoryName : '',
    sessionTitle: typeof props.title === 'string' ? props.title : '',
    isLive: props.gaEvent !== 'click_sidebar_offline_channel' && typeof props.viewerCount === 'number',
    isReserved: props.isReserved === true,
    viewerCount: typeof props.viewerCount === 'number' ? props.viewerCount : 0,
    showViewerCount: props.showViewCount !== false,
  };
}

export function nativeSidebarChildren(value: unknown): NativeSidebarElement[] {
  if (Array.isArray(value)) return value.flatMap(nativeSidebarChildren);
  return isValidElement<Record<string, unknown>>(value) ? [value] : [];
}

export function replaceNativeSidebarChildren(element: NativeSidebarElement, children: ReactNode): NativeSidebarElement {
  return { ...element, props: { ...element.props, children } };
}

export function findNativeFollowing(section: ReactFiber): NativeFollowing | null {
  const container = section.return;
  if (!container || typeof container.type !== 'function') return null;
  const children = nativeSidebarChildren(container.memoizedProps && Reflect.get(container.memoizedProps, 'children'));
  const heading = children.find((element) => typeof element.props.children === 'string' && 'Icon' in element.props);
  const icon = heading?.props.Icon as { displayName?: string } | undefined;
  if (
    !heading ||
    (!children.some((element) => element.props.sectionName === 'following') &&
      icon?.displayName !== 'HeartFilledIcon' &&
      heading.props.children !== 'Following')
  ) {
    return null;
  }

  const owner = findFiberParent(
    container.return,
    (fiber) => typeof fiber.type === 'function' && readRowLimitState(fiber) !== null,
  );
  if (!owner) return null;

  return {
    fiber: container,
    owner,
    heading,
    rowLimit: () => readRowLimitState(owner)?.count ?? 5,
    setRowLimit: (limit) => {
      const state = readRowLimitState(owner);
      if (state && state.count !== limit) state.queue.dispatch(limit);
    },
    refresh: (onMounted) => {
      const state = readRowLimitState(owner);
      if (!state) return;
      onMounted(() => state.queue.dispatch((current) => (current === state.count + 1 ? state.count : current)));
      state.queue.dispatch(state.count + 1);
    },
  };
}

export function findNativeSidebar(section: ReactFiber): NativeSidebar | null {
  const following = findNativeFollowing(section);
  if (!following) return null;

  const onlineRow = findReactComponent(isNativeOnlineRow, following.owner) ?? findReactComponent(isNativeOnlineRow);
  const offlineRow = findReactComponent<Record<string, unknown>>(
    (fiber) =>
      typeof fiber.type === 'function' &&
      typeof fiber.memoizedProps?.slug === 'string' &&
      fiber.memoizedProps.gaEvent === 'click_sidebar_offline_channel',
    following.owner,
  );
  const linkFiber =
    offlineRow?.child ??
    (onlineRow?.child &&
      findReactComponent<Record<string, unknown>>(
        (fiber) => typeof fiber.memoizedProps?.href === 'string' && typeof fiber.memoizedProps.isActive === 'boolean',
        onlineRow.child.child,
      ));

  const rows: NativeSidebarRows = {
    online: cloneFiberElement(onlineRow),
    offline: cloneFiberElement(offlineRow),
    link: cloneFiberElement(linkFiber),
  };
  return hasNativeSidebarRow(rows) ? { ...following, rows } : null;
}

export function findNativeSidebarStore(fiber: ReactFiber): NativeSidebarStore | null {
  const provider = findFiberParent<{ value?: unknown }>(
    fiber,
    (parent) => {
      const store = asRecord(parent.memoizedProps?.value);
      if (typeof store?.getState !== 'function' || typeof store.subscribe !== 'function') return false;
      const state = asRecord(store.getState());
      return typeof state?.state === 'string' && typeof state.toggleSidebar === 'function';
    },
    60,
  );
  return (provider?.memoizedProps?.value as NativeSidebarStore | undefined) ?? null;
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
    ) {
      continue;
    }
    const observer = candidate as unknown as NativeFollowingQuery;
    const key = observer.getCurrentQuery().queryKey;
    if (Array.isArray(key) && key[0] === 'Channel' && key[1] === 'followedChannelsForSidebar') return observer;
  }
  return null;
}

function parseFollowingResult(result: NativeFollowingResult) {
  const pages = asRecord(result.data)?.pages;
  const parsed = Array.isArray(pages) ? pages.map(readFollowedChannelsPage) : [];
  const valid = parsed.length > 0 && parsed.every((page) => page !== null);
  const bySlug = new Map<string, FollowedChannel>();
  for (const page of parsed) {
    for (const channel of page?.channels ?? []) {
      bySlug.set(channel.channelSlug.toLowerCase(), channel);
    }
  }
  return {
    channels: [...bySlug.values()],
    valid,
    cursor: JSON.stringify(parsed.at(-1)?.nextCursor ?? null),
  };
}

export function watchNativeFollowingQuery(
  observer: NativeFollowingQuery,
  onChange: (snapshot: NativeFollowingSnapshot) => void,
): { load: () => void; stop: () => void } {
  const state = { stopped: false, requested: false, fetching: false, retry: false, error: false };
  const visitedCursors = new Set<string>();
  const controller = new AbortController();

  let result = observer.getCurrentResult();
  let parsed = parseFollowingResult(result);
  let overview: FollowedChannel[] | null = null;
  let loadingOverview = false;
  let channels = parsed.channels;
  let detailed = new Set(channels.map((channel) => channel.channelSlug));
  let snapshot: NativeFollowingSnapshot | null = null;
  let refreshTimer: number | undefined;
  let refreshedAt = Date.now();

  const mergeChannels = (): void => {
    detailed = new Set(parsed.channels.map((channel) => channel.channelSlug));
    if (parsed.valid && result.isSuccess && !result.hasNextPage) overview = null;
    if (!overview) {
      channels = parsed.channels;
      return;
    }
    const combined = new Map(overview.map((channel) => [channel.channelSlug, channel]));
    for (const channel of parsed.channels) combined.set(channel.channelSlug, channel);
    channels = [...combined.values()];
  };

  const syncResult = (): NativeFollowingResult => {
    const next = observer.getCurrentResult();
    const dataChanged = next.data !== result.data;
    const statusChanged = next.isSuccess !== result.isSuccess || next.hasNextPage !== result.hasNextPage;
    if (dataChanged) parsed = parseFollowingResult(next);
    result = next;
    if (dataChanged || statusChanged) mergeChannels();
    return result;
  };

  const publish = (): void => {
    if (state.stopped) return;
    const current = syncResult();
    const next: NativeFollowingSnapshot = {
      channels,
      detailed,
      complete: overview !== null || (parsed.valid && current.isSuccess === true && current.hasNextPage !== true),
      error: state.error || current.isError === true || current.isFetchNextPageError === true,
    };
    if (snapshot?.channels === next.channels && snapshot.complete === next.complete && snapshot.error === next.error) {
      return;
    }
    snapshot = next;
    onChange(next);
  };

  const advance = async (refresh = false): Promise<void> => {
    if (state.stopped || !state.requested || state.fetching) return;
    const current = syncResult();
    if (current.isFetching || current.isFetchingNextPage) return;

    const failed = current.isError === true || current.isFetchNextPageError === true;
    if (failed && !state.retry) {
      state.requested = false;
      publish();
      return;
    }
    if (!refresh && !failed && parsed.valid && current.isSuccess && !current.hasNextPage) {
      visitedCursors.clear();
      publish();
      return;
    }
    if (!refresh && !failed && current.isSuccess && !parsed.valid) {
      state.error = true;
      state.requested = false;
      publish();
      return;
    }

    const fetchNext = !refresh && current.hasNextPage === true && parsed.valid;
    const progressKey = fetchNext ? `next:${parsed.cursor}` : 'refetch';
    if (visitedCursors.has(progressKey)) {
      state.error = true;
      state.requested = false;
      publish();
      return;
    }

    visitedCursors.add(progressKey);
    state.fetching = true;
    state.retry = false;
    publish();

    try {
      if (fetchNext) await observer.fetchNextPage({ cancelRefetch: false });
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
    refreshTimer = window.setInterval(refreshIfDue, RefreshIntervalMs);
  };

  const refreshIfDue = (): void => {
    if (
      state.stopped ||
      document.hidden ||
      !navigator.onLine ||
      state.fetching ||
      Date.now() - refreshedAt < RefreshIntervalMs
    ) {
      return;
    }
    refreshedAt = Date.now();
    scheduleRefresh();
    if (observer.getCurrentResult().isFetching) return;
    state.requested = true;
    state.retry = true;
    state.error = false;
    visitedCursors.clear();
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
        refreshedAt = Date.now();
        scheduleRefresh();
        document.addEventListener('visibilitychange', refreshIfDue, { signal: controller.signal });
        window.addEventListener('online', refreshIfDue, { signal: controller.signal });
      }
      state.requested = true;
      state.retry = true;
      state.error = false;
      visitedCursors.clear();

      if (!overview && !loadingOverview && !snapshot?.complete) {
        loadingOverview = true;
        // Larger native pages omit tooltip metadata; Kick's sidebar query fills in full row details.
        void getFollowedChannels(controller.signal, { overview: true })
          .then((loaded) => {
            if (state.stopped) return;
            overview = loaded;
            mergeChannels();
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
