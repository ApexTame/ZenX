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

export type NativeSidebarHoverCards = Map<string, unknown> | Record<string, unknown>;

export interface NativeSidebarHoverCardStoreState {
  cards: NativeSidebarHoverCards;
  cardVersion?: number;
  isMoving: boolean;
  enterRow: (value: string, card: unknown, isMoving?: boolean) => void;
}

export interface NativeSidebarHoverCardStore {
  getState: () => NativeSidebarHoverCardStoreState;
  setState: (
    partial:
      | Partial<NativeSidebarHoverCardStoreState>
      | ((state: NativeSidebarHoverCardStoreState) => Partial<NativeSidebarHoverCardStoreState>),
  ) => void;
  subscribe: (listener: () => void) => () => void;
}

export interface NativeHoverCardApi {
  open: boolean;
  triggerValue: string | null;
  setOpen: (open: boolean) => void;
}

export interface SidebarHoverCardHook {
  stripPreview?: () => boolean;
  suppressOpen?: () => boolean;
}

interface SidebarHoverCardController {
  originalEnterRow: NativeSidebarHoverCardStoreState['enterRow'];
  wrappedEnterRow: NativeSidebarHoverCardStoreState['enterRow'];
  hooks: Set<SidebarHoverCardHook>;
}

const hoverCardControllers = new WeakMap<NativeSidebarHoverCardStore, SidebarHoverCardController>();

function stripHoverCardPreview(card: unknown): unknown {
  const record = asRecord(card);
  if (!record || (record.hasPreview !== true && record.channelId === undefined)) return card;
  return { ...record, channelId: undefined, hasPreview: false };
}

function hasHoverCards(cards: NativeSidebarHoverCards): boolean {
  return cards instanceof Map ? cards.size > 0 : Object.keys(cards).length > 0;
}

function createEmptyHoverCards(cards: NativeSidebarHoverCards): NativeSidebarHoverCards {
  return cards instanceof Map ? new Map<string, unknown>() : {};
}

function mapHoverCards(
  cards: NativeSidebarHoverCards,
  transform: (card: unknown) => unknown,
): { cards: NativeSidebarHoverCards; changed: boolean } {
  if (cards instanceof Map) {
    let changed = false;
    const next = new Map<string, unknown>();
    for (const [key, card] of cards) {
      const updated = transform(card);
      if (updated !== card) changed = true;
      next.set(key, updated);
    }
    return { cards: changed ? next : cards, changed };
  }

  let changed = false;
  const next: Record<string, unknown> = {};
  for (const [key, card] of Object.entries(cards)) {
    const updated = transform(card);
    if (updated !== card) changed = true;
    next[key] = updated;
  }
  return { cards: changed ? next : cards, changed };
}

function nextCardVersion(state: NativeSidebarHoverCardStoreState): Partial<NativeSidebarHoverCardStoreState> {
  return typeof state.cardVersion === 'number' ? { cardVersion: state.cardVersion + 1 } : {};
}

export function clearSidebarHoverCards(store: NativeSidebarHoverCardStore): void {
  if (!hasHoverCards(store.getState().cards)) return;
  store.setState((state) => ({
    cards: createEmptyHoverCards(state.cards),
    ...nextCardVersion(state),
  }));
}

/** Coordinates multiple sidebar HoverCard consumers so interleaved enable/disable always restores cleanly. */
export function registerSidebarHoverCardHook(
  store: NativeSidebarHoverCardStore,
  hook: SidebarHoverCardHook,
): () => void {
  let controller = hoverCardControllers.get(store);
  if (!controller) {
    const originalEnterRow = store.getState().enterRow;
    const hooks = new Set<SidebarHoverCardHook>();
    const wrappedEnterRow: NativeSidebarHoverCardStoreState['enterRow'] = (value, card, isMoving) => {
      let strip = false;
      for (const entry of hooks) {
        if (entry.suppressOpen?.()) return;
        if (entry.stripPreview?.()) strip = true;
      }
      const nextCard = strip ? stripHoverCardPreview(card) : card;
      if (isMoving === undefined) originalEnterRow(value, nextCard);
      else originalEnterRow(value, nextCard, isMoving);
    };
    controller = { originalEnterRow, wrappedEnterRow, hooks };
    hoverCardControllers.set(store, controller);
    store.setState({ enterRow: wrappedEnterRow });
  }

  controller.hooks.add(hook);
  if (hook.stripPreview?.() && hasHoverCards(store.getState().cards)) {
    store.setState((state) => {
      const mapped = mapHoverCards(state.cards, stripHoverCardPreview);
      if (!mapped.changed) return state;
      return { cards: mapped.cards, ...nextCardVersion(state) };
    });
  }

  let released = false;
  return (): void => {
    if (released) return;
    released = true;
    const active = hoverCardControllers.get(store);
    if (!active) return;
    active.hooks.delete(hook);
    if (active.hooks.size > 0) {
      clearSidebarHoverCards(store);
      return;
    }
    hoverCardControllers.delete(store);
    store.setState((state) => {
      const clearCards = hasHoverCards(state.cards);
      const restoreEnterRow = state.enterRow === active.wrappedEnterRow;
      if (!clearCards && !restoreEnterRow) return state;
      return {
        ...(clearCards ? { cards: createEmptyHoverCards(state.cards), ...nextCardVersion(state) } : {}),
        ...(restoreEnterRow ? { enterRow: active.originalEnterRow } : {}),
      };
    });
  };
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
    (fiber) => typeof fiber.type === 'function' && findNativeFollowingQuery(fiber) !== null,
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
    rowLimit: () => readRowLimitState(owner)?.count ?? Number.MAX_SAFE_INTEGER,
    setRowLimit: (limit) => {
      const state = readRowLimitState(owner);
      if (state && state.count !== limit) state.queue.dispatch(limit);
    },
    refresh: (onMounted) => {
      const state = readRowLimitState(owner);
      if (state) {
        onMounted(() => state.queue.dispatch((current) => (current === state.count + 1 ? state.count : current)));
        state.queue.dispatch(state.count + 1);
        return;
      }
      // Kick's "next" Following owner uses infinite scroll without a local row-limit state hook.
      findNativeFollowingQuery(owner)
        ?.refetch({ cancelRefetch: false })
        .catch(() => undefined);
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

export function asSidebarHoverCardStore(value: unknown): NativeSidebarHoverCardStore | null {
  const store = asRecord(value);
  if (
    typeof store?.getState !== 'function' ||
    typeof store.setState !== 'function' ||
    typeof store.subscribe !== 'function'
  ) {
    return null;
  }
  const state = asRecord(store.getState());
  const validCards = state?.cards instanceof Map || asRecord(state?.cards) !== null;
  if (!state || !validCards || typeof state.enterRow !== 'function') return null;
  return store as unknown as NativeSidebarHoverCardStore;
}

export function asNativeHoverCardApi(value: unknown): NativeHoverCardApi | null {
  const api = asRecord(value);
  if (
    typeof api?.open !== 'boolean' ||
    typeof api.setOpen !== 'function' ||
    !('triggerValue' in api) ||
    typeof api.getContentProps !== 'function'
  ) {
    return null;
  }
  return api as unknown as NativeHoverCardApi;
}

export function findSidebarHoverCardStore(fiber: ReactFiber): NativeSidebarHoverCardStore | null {
  const provider = findFiberParent<{ value?: unknown }>(
    fiber,
    (parent) => asSidebarHoverCardStore(parent.memoizedProps?.value) !== null,
    80,
  );
  return asSidebarHoverCardStore(provider?.memoizedProps?.value);
}

export function findNativeHoverCardApi(fiber: ReactFiber): NativeHoverCardApi | null {
  const provider = findFiberParent<{ value?: unknown }>(
    fiber,
    (parent) => asNativeHoverCardApi(parent.memoizedProps?.value) !== null,
    80,
  );
  return asNativeHoverCardApi(provider?.memoizedProps?.value);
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
