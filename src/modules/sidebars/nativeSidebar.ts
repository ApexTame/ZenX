import { createElement, isValidElement } from 'react';
import type { ElementType, ReactElement, ReactNode } from 'react';
import { findFiberParent, findReactComponent } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import type { FollowedChannel } from '~/types/channel';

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

interface RowLimitQueue {
  dispatch: (update: number | ((current: number) => number)) => void;
  lastRenderedState?: number;
}

function rowLimitState(owner: ReactFiber): { count: number; queue: RowLimitQueue } | null {
  for (let hook = owner.memoizedState; hook; hook = hook.next) {
    const queue = Reflect.get(hook, 'queue') as RowLimitQueue | undefined;
    if (typeof hook.memoizedState === 'number' && typeof queue?.dispatch === 'function')
      return { count: queue.lastRenderedState ?? hook.memoizedState, queue };
  }
  return null;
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

export function hasAllNativeSidebarRows(rows: NativeSidebarRows | null | undefined): boolean {
  return Boolean(rows?.online && rows.offline && rows.link);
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
  )
    return null;
  const owner = findFiberParent(
    container.return,
    (fiber) => typeof fiber.type === 'function' && rowLimitState(fiber) !== null,
  );
  if (!owner) return null;
  return {
    fiber: container,
    owner,
    heading,
    rowLimit: () => rowLimitState(owner)?.count ?? 5,
    setRowLimit: (limit) => {
      const state = rowLimitState(owner);
      if (state && state.count !== limit) state.queue.dispatch(limit);
    },
    refresh: (onMounted) => {
      const state = rowLimitState(owner);
      if (!state) return;
      onMounted(() => state.queue.dispatch((current) => (current === state.count + 1 ? state.count : current)));
      state.queue.dispatch(state.count + 1);
    },
  };
}

function cloneFiberElement(fiber: ReactFiber | null | undefined): NativeSidebarElement | null {
  return fiber?.memoizedProps
    ? (createElement(fiber.elementType as ElementType, fiber.memoizedProps) as NativeSidebarElement)
    : null;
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
