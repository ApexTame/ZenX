import { createElement, isValidElement } from 'react';
import type { ElementType, ReactElement, ReactNode } from 'react';
import { findFiberParent, findReactComponent, getReactHost } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';

export type NativeSidebarElement = ReactElement<Record<string, unknown>>;

export interface NativeFollowing {
  fiber: ReactFiber;
  owner: ReactFiber;
  host: HTMLElement;
  heading: NativeSidebarElement;
  rowLimit: () => number;
  refresh: (onMounted: (restore: () => void) => void) => void;
}

export interface NativeSidebar extends NativeFollowing {
  channel: NativeSidebarElement;
  offlineChannel: NativeSidebarElement | null;
}

export function nativeSidebarChildren(value: unknown): NativeSidebarElement[] {
  if (Array.isArray(value)) return value.flatMap(nativeSidebarChildren);
  return isValidElement<Record<string, unknown>>(value) ? [value] : [];
}

export function findNativeFollowing(section: ReactFiber): NativeFollowing | null {
  const container = section.return;
  const host = getReactHost(section);
  if (!container || typeof container.type !== 'function' || !host) return null;
  const children = nativeSidebarChildren(container.memoizedProps && Reflect.get(container.memoizedProps, 'children'));
  const heading = children.find((element) => typeof element.props.children === 'string' && 'Icon' in element.props);
  const follows = children.some((element) => element.props.sectionName === 'following');
  const icon = heading?.props.Icon as { displayName?: string } | undefined;
  if (!heading || (!follows && icon?.displayName !== 'HeartFilledIcon' && heading.props.children !== 'Following'))
    return null;
  const owner = findFiberParent(container.return, (fiber) => {
    if (typeof fiber.type !== 'function') return false;
    for (let hook = fiber.memoizedState; hook; hook = hook.next) {
      const queue = Reflect.get(hook, 'queue') as { dispatch?: unknown } | undefined;
      if (typeof hook.memoizedState === 'number' && typeof queue?.dispatch === 'function') return true;
    }
    return false;
  });
  if (!owner) return null;
  return {
    fiber: container,
    owner,
    host,
    heading,
    rowLimit: () => {
      for (let hook = owner.memoizedState; hook; hook = hook.next) {
        const queue = Reflect.get(hook, 'queue') as { dispatch?: unknown; lastRenderedState?: unknown } | undefined;
        if (typeof hook.memoizedState !== 'number' || typeof queue?.dispatch !== 'function') continue;
        return typeof queue.lastRenderedState === 'number' ? queue.lastRenderedState : hook.memoizedState;
      }
      return 5;
    },
    refresh: (onMounted) => {
      for (let hook = owner.memoizedState; hook; hook = hook.next) {
        const count = hook.memoizedState;
        const queue = Reflect.get(hook, 'queue') as
          { dispatch?: (update: number | ((value: number) => number)) => void } | undefined;
        if (typeof count !== 'number' || typeof queue?.dispatch !== 'function') continue;
        const dispatch = queue.dispatch;
        // Schedule a native render, then restore its row limit during the layout commit, before paint.
        onMounted(() => dispatch((current) => (current === count + 1 ? count : current)));
        dispatch(count + 1);
        return;
      }
    },
  };
}

export function findNativeSidebar(section: ReactFiber): NativeSidebar | null {
  const following = findNativeFollowing(section);
  if (!following) return null;
  const { owner } = following;
  const offline = findReactComponent<Record<string, unknown>>(
    (fiber) =>
      typeof fiber.memoizedProps?.slug === 'string' &&
      fiber.memoizedProps.gaEvent === 'click_sidebar_offline_channel' &&
      fiber.memoizedProps.sectionName !== 'zenx-favorites',
    owner,
  );
  const channelFiber =
    findReactComponent<Record<string, unknown>>(
      (fiber) => typeof fiber.memoizedProps?.slug === 'string' && fiber.memoizedProps.sectionName === 'following',
      owner,
    ) ??
    findReactComponent<Record<string, unknown>>(
      (fiber) =>
        typeof fiber.memoizedProps?.slug === 'string' &&
        typeof fiber.memoizedProps.viewerCount === 'number' &&
        typeof fiber.memoizedProps.sectionName === 'string' &&
        fiber.memoizedProps.sectionName !== 'zenx-favorites',
    ) ??
    offline;
  const link = channelFiber?.child;
  if (!link?.memoizedProps || (!('tooltipContent' in link.memoizedProps) && channelFiber !== offline)) return null;
  const offlineLink =
    offline?.child ??
    findReactComponent<Record<string, unknown>>(
      (fiber) => typeof fiber.memoizedProps?.href === 'string' && typeof fiber.memoizedProps.isActive === 'boolean',
      link.child,
    );
  return {
    ...following,
    channel: createElement(link.elementType as ElementType, link.memoizedProps) as NativeSidebarElement,
    offlineChannel: offlineLink?.memoizedProps
      ? (createElement(
          offlineLink.elementType as ElementType,
          offline?.child?.memoizedProps ?? link.memoizedProps,
        ) as NativeSidebarElement)
      : null,
  };
}

export function replaceNativeSidebarChildren(element: NativeSidebarElement, children: ReactNode): NativeSidebarElement {
  return { ...element, props: { ...element.props, children } };
}
