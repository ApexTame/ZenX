import { useSyncExternalStore } from 'react';
import { findReactComponent, getReactHost, watchReactComponents } from '~/composables/UseReactHook';
import { findNativeFollowing, findNativeSidebar } from '~/modules/sidebars/nativeSidebar';
import type { NativeFollowing, NativeSidebar } from '~/modules/sidebars/nativeSidebar';
import {
  findNativeFollowingQuery,
  watchNativeFollowingQuery,
} from '~/modules/sidebars/sidebar-following-tools/nativeFollowingQuery';
import { findNativeSidebarStore } from '~/modules/sidebars/sidebar-following-tools/nativeSidebarStore';
import type {
  NativeFollowingQuery,
  NativeFollowingSnapshot,
} from '~/modules/sidebars/sidebar-following-tools/nativeFollowingQuery';
import type { NativeSidebarStore } from '~/modules/sidebars/sidebar-following-tools/nativeSidebarStore';

interface SidebarSnapshot extends NativeFollowingSnapshot {
  following: NativeFollowing | null;
  followingHost: HTMLElement | null;
  template: NativeSidebar | null;
  expanded: boolean;
  load: () => void;
}

const listeners = new Set<() => void>();
const empty: SidebarSnapshot = {
  following: null,
  followingHost: null,
  template: null,
  channels: [],
  detailed: new Set(),
  complete: false,
  error: false,
  expanded: false,
  load: () => undefined,
};
let snapshot = empty;
let stopWatching: (() => void) | null = null;

function publish(next: Partial<SidebarSnapshot>): void {
  snapshot = { ...snapshot, ...next };
  listeners.forEach((notify) => notify());
}

function watchSidebar(): () => void {
  let current: NativeFollowing | null = null;
  return watchReactComponents<
    { enabled?: boolean },
    {
      following: NativeFollowing;
      host: HTMLElement;
      observer: NativeFollowingQuery;
      store: NativeSidebarStore;
      template: NativeSidebar | null;
    }
  >({
    identify: (fiber) => {
      if (typeof fiber.type !== 'function' || fiber.memoizedProps?.enabled !== true) return null;
      const section = findReactComponent((child) => child.type === 'section', fiber);
      const following = section && findNativeFollowing(section);
      if (!following || (following.owner !== fiber && following.owner.alternate !== fiber)) return null;
      const observer = findNativeFollowingQuery(fiber);
      const store = findNativeSidebarStore(fiber);
      const host = getReactHost(section!);
      if (!observer || !store || !host) return null;
      const sameOwner = current && (current.owner === fiber || current.owner.alternate === fiber);
      const template =
        sameOwner && snapshot.template?.onlineLink && snapshot.template.offlineLink
          ? snapshot.template
          : findNativeSidebar(section!);
      if (sameOwner) {
        const improved =
          template &&
          (!snapshot.template ||
            (!snapshot.template.offlineLink && template.offlineLink) ||
            (!snapshot.template.onlineLink && template.onlineLink));
        if (snapshot.followingHost !== host || improved)
          publish({ followingHost: host, template: improved ? template : snapshot.template });
      }
      return { key: 'following', data: { following, host, observer, store, template } };
    },
    hook: (_fiber, { following, host, observer, store, template }) => {
      current = following;
      publish({ ...empty, following, followingHost: host, template, expanded: store.getState().state === 'open' });
      const query = watchNativeFollowingQuery(observer, (result) => {
        if (current === following) publish(result);
      });
      publish({ load: query.load });
      const stopStore = store.subscribe(() => {
        const expanded = store.getState().state === 'open';
        if (current === following && expanded !== snapshot.expanded) publish({ expanded });
      });
      return (): void => {
        query.stop();
        stopStore();
        if (current !== following) return;
        current = null;
        publish(empty);
      };
    },
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  stopWatching ??= watchSidebar();
  return (): void => {
    listeners.delete(listener);
    if (listeners.size) return;
    stopWatching?.();
    stopWatching = null;
    snapshot = empty;
  };
}

export function useNativeSidebar(): SidebarSnapshot {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => snapshot,
  );
}
