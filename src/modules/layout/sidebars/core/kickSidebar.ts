import { createElement, isValidElement } from 'react';
import type { ComponentType, ElementType, ReactElement, ReactNode } from 'react';
import { asRecord } from '~/common/objects';
import { findFiberParent, findReactComponent } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import { getFollowedChannels, readFollowedChannel, readFollowedChannelsPage } from '~/lib/Kick/getChannel';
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
  container: NativeSidebarElement;
  heading: NativeSidebarElement;
  body: NativeSidebarElement | null;
  trailing: NativeSidebarElement[];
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
  getCurrentQuery: () => { queryKey?: unknown; state?: { data?: unknown } };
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

export function isSidebarViewerCountProp(value: unknown): value is number | null {
  return typeof value === 'number' || value === null;
}

export function isNativeOnlineRow(fiber: ReactFiber<Record<string, unknown>>): boolean {
  return (
    typeof fiber.type === 'function' &&
    typeof fiber.memoizedProps?.slug === 'string' &&
    isSidebarViewerCountProp(fiber.memoizedProps.viewerCount) &&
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
    isLive: props.gaEvent !== 'click_sidebar_offline_channel' && isSidebarViewerCountProp(props.viewerCount),
    isReserved: props.isReserved === true,
    viewerCount: typeof props.viewerCount === 'number' ? props.viewerCount : 0,
    showViewerCount: props.viewerCount !== null && props.showViewCount !== false,
  };
}

export function nativeSidebarChildren(value: unknown): NativeSidebarElement[] {
  if (Array.isArray(value)) return value.flatMap(nativeSidebarChildren);
  return isValidElement<Record<string, unknown>>(value) ? [value] : [];
}

export function replaceNativeSidebarChildren(element: NativeSidebarElement, children: ReactNode): NativeSidebarElement {
  return { ...element, props: { ...element.props, children } };
}

function getElementDisplayName(element: NativeSidebarElement): string {
  const type = element.type as { displayName?: string; name?: string } | string | undefined;
  if (typeof type === 'string') return type;
  return type?.displayName ?? type?.name ?? '';
}

function isModernSectionHeading(element: NativeSidebarElement): boolean {
  if (getElementDisplayName(element) === 'Sidebar.SectionName') return true;
  const parts = nativeSidebarChildren(element.props.children);
  return (
    parts.length >= 2 &&
    parts.some(
      (part) => getElementDisplayName(part) === 'SidebarSectionLabel' || typeof part.props.children === 'string',
    )
  );
}

function isSectionHeading(element: NativeSidebarElement): boolean {
  return (typeof element.props.children === 'string' && 'Icon' in element.props) || isModernSectionHeading(element);
}

function isSectionBody(element: NativeSidebarElement): boolean {
  return getElementDisplayName(element) === 'SidebarSectionBody';
}

export function renderNativeSidebarHeading(
  heading: NativeSidebarElement,
  Icon: ComponentType,
  label: ReactNode,
  key?: string,
): NativeSidebarElement {
  const base = key ? { ...heading, key } : heading;
  if ('Icon' in heading.props) {
    return replaceNativeSidebarChildren({ ...base, props: { ...base.props, Icon } }, label);
  }

  const parts = nativeSidebarChildren(heading.props.children);
  let replacedIcon = false;
  let replacedLabel = false;
  const nextParts = parts.map((part) => {
    const name = getElementDisplayName(part);
    if (
      !replacedIcon &&
      (name === 'SidebarSectionIcon' || (!replacedLabel && typeof part.props.children !== 'string'))
    ) {
      replacedIcon = true;
      return replaceNativeSidebarChildren(part, createElement(Icon));
    }
    if (!replacedLabel && (name === 'SidebarSectionLabel' || typeof part.props.children === 'string')) {
      replacedLabel = true;
      return replaceNativeSidebarChildren(part, label);
    }
    return part;
  });

  if (replacedLabel) return replaceNativeSidebarChildren(base, nextParts);
  return replaceNativeSidebarChildren(base, label);
}

export function findNativeFollowing(section: ReactFiber): NativeFollowing | null {
  const container = section.return;
  if (!container || typeof container.type !== 'function') return null;

  const owner = findFiberParent(
    container.return,
    (fiber) =>
      typeof fiber.type === 'function' && readRowLimitState(fiber) !== null && findNativeFollowingQuery(fiber) !== null,
  );
  if (!owner) return null;

  const children = nativeSidebarChildren(container.memoizedProps && Reflect.get(container.memoizedProps, 'children'));
  const heading = children.find(isSectionHeading);
  if (!heading) return null;

  const bodyIndex = children.findIndex(isSectionBody);
  const body = bodyIndex >= 0 ? children[bodyIndex]! : null;
  const trailing = bodyIndex >= 0 ? children.slice(bodyIndex + 1) : [];
  const containerElement = cloneFiberElement(container);
  if (!containerElement) return null;

  // Kick wraps `Sidebar.Container` in an intermediate FollowingSection component under `owner`.
  let directFiber = container;
  while (directFiber.return && directFiber.return !== owner && directFiber.return !== owner.alternate) {
    directFiber = directFiber.return;
  }

  return {
    fiber: typeof directFiber.type === 'function' ? directFiber : container,
    owner,
    container: containerElement,
    heading,
    body,
    trailing,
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
    const raw = hook.memoizedState;
    if (typeof raw !== 'object' || raw === null) continue;
    const candidate = raw as Record<string, unknown>;
    if (
      typeof candidate.getCurrentQuery !== 'function' ||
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

function parseFollowingResult(observer: NativeFollowingQuery, result: NativeFollowingResult) {
  const rawPages = asRecord(observer.getCurrentQuery().state?.data)?.pages;
  const selectedPages = asRecord(result.data)?.pages;
  const pages = Array.isArray(rawPages) && rawPages.length > 0 ? rawPages : selectedPages;
  if (!Array.isArray(pages) || pages.length === 0) {
    return { channels: [] as FollowedChannel[], valid: false, cursor: 'null' };
  }

  const bySlug = new Map<string, FollowedChannel>();
  let valid = true;
  let lastCursor: number | string | null = null;

  for (const page of pages) {
    if (Array.isArray(page)) {
      for (const item of page) {
        const channel = readFollowedChannel(item);
        if (channel) bySlug.set(channel.channelSlug.toLowerCase(), channel);
      }
      lastCursor = `${pages.length}:${bySlug.size}`;
      continue;
    }

    const parsedPage = readFollowedChannelsPage(page);
    if (!parsedPage) {
      valid = false;
      continue;
    }
    for (const channel of parsedPage.channels) {
      bySlug.set(channel.channelSlug.toLowerCase(), channel);
    }
    lastCursor = parsedPage.nextCursor;
  }

  return {
    channels: [...bySlug.values()],
    valid,
    cursor: JSON.stringify(lastCursor),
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
  let rawData = observer.getCurrentQuery().state?.data;
  let parsed = parseFollowingResult(observer, result);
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
    const nextRawData = observer.getCurrentQuery().state?.data;
    const dataChanged = next.data !== result.data || nextRawData !== rawData;
    const statusChanged = next.isSuccess !== result.isSuccess || next.hasNextPage !== result.hasNextPage;
    if (dataChanged) parsed = parseFollowingResult(observer, next);
    result = next;
    rawData = nextRawData;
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
        advance();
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
    advance(true);
  };

  const unsubscribe = observer.subscribe(() => {
    publish();
    advance();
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
        getFollowedChannels(controller.signal, { overview: true })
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
      advance();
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
