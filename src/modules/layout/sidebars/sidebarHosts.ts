import { useSyncExternalStore } from 'react';
import { findReactComponent, getReactHost, watchReactComponents } from '~/composables/UseReactHook';
import { readSidebarChannel } from '~/modules/layout/sidebars/nativeSidebar';
import type { FollowedChannel } from '~/types/channel';

export interface SidebarRowHost {
  id: number;
  element: HTMLElement;
  name: HTMLElement | null;
  channel: FollowedChannel;
  section: string;
}

const listeners = new Set<() => void>();
let snapshot: readonly SidebarRowHost[] = [];
let stopWatching: (() => void) | null = null;

function watchRows(): () => void {
  const rows = new Map<HTMLElement, SidebarRowHost>();
  const ids = new WeakMap<HTMLElement, number>();
  let nextId = 0;
  let queued = false;
  let active = true;
  const publish = (): void => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      if (!active) return;
      snapshot = [...rows.values()];
      listeners.forEach((notify) => notify());
    });
  };
  const stop = watchReactComponents<Record<string, unknown>, SidebarRowHost>({
    identify: (fiber) => {
      if (typeof fiber.type !== 'function' || !fiber.memoizedProps) return null;
      const channel = readSidebarChannel(fiber.memoizedProps);
      const element = channel && getReactHost(fiber);
      if (!channel || !element) return null;
      const name = findReactComponent<{ children?: unknown }>(
        (child) =>
          child.type === 'span' &&
          child.memoizedProps?.children === channel.username &&
          child.stateNode instanceof HTMLElement &&
          element.contains(child.stateNode),
        fiber,
      );
      const section =
        typeof fiber.memoizedProps.sectionName === 'string' ? fiber.memoizedProps.sectionName : 'following';
      const nameHost = name ? getReactHost(name) : null;
      const target = nameHost ?? element;
      const id = ids.get(target) ?? nextId++;
      ids.set(target, id);
      return {
        key: JSON.stringify([id, channel, section]),
        data: { id, element, name: nameHost, channel, section },
      };
    },
    hook: (_fiber, row) => {
      rows.set(row.element, row);
      publish();
      return (): void => {
        if (rows.get(row.element) === row) rows.delete(row.element);
        publish();
      };
    },
  });
  return (): void => {
    active = false;
    stop();
    snapshot = [];
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  stopWatching ??= watchRows();
  return (): void => {
    listeners.delete(listener);
    if (listeners.size) return;
    stopWatching?.();
    stopWatching = null;
  };
}

export function useSidebarRows(): readonly SidebarRowHost[] {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => snapshot,
  );
}
