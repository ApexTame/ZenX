import { useSyncExternalStore } from 'react';
import { findReactComponent, getReactFiber, getReactHost, watchReactComponents } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import { createObjectId } from '~/composables/usePlayerHost';
import { readModuleSetting } from '~/db/moduleSettings';
import {
  findNativeFollowing,
  findNativeFollowingQuery,
  findNativeSidebarRows,
  findNativeSidebarStore,
  hasAllNativeSidebarRows,
  mergeNativeSidebarRows,
  readSidebarChannel,
  watchNativeFollowingQuery,
} from '~/modules/layout/sidebars/core/kickSidebar';
import type {
  NativeFollowing,
  NativeFollowingQuery,
  NativeFollowingSnapshot,
  NativeSidebarRows,
  NativeSidebarStore,
} from '~/modules/layout/sidebars/core/kickSidebar';
import type { SidebarRowHost, SidebarTab } from '~/modules/layout/sidebars/core/sidebarTypes';

export interface NativeSidebarSnapshot extends NativeFollowingSnapshot {
  following: NativeFollowing | null;
  templates: NativeSidebarRows | null;
  expanded: boolean;
  load: () => void;
}

export interface SidebarPreferences {
  tab: SidebarTab;
  ascending: boolean;
  searchQuery: string;
}

const EnhancedSidebarSettingIds = [
  'sidebar-online-offline',
  'sidebar-viewer-sort',
  'sidebar-favorites',
  'sidebar-following-tools',
  'auto-expand-following',
] as const;

const ReadyFallbackMs = 3_000;

// --- Native Following & Sidebar Store ---

const sidebarListeners = new Set<() => void>();
const emptySidebarSnapshot: NativeSidebarSnapshot = {
  following: null,
  templates: null,
  channels: [],
  detailed: new Set(),
  complete: false,
  error: false,
  expanded: false,
  load: () => undefined,
};
let sidebarSnapshot: NativeSidebarSnapshot = emptySidebarSnapshot;
let stopSidebarWatch: (() => void) | null = null;

function publishSidebar(next: Partial<NativeSidebarSnapshot>): void {
  sidebarSnapshot = { ...sidebarSnapshot, ...next };
  sidebarListeners.forEach((notify) => notify());
}

function hasNewTemplateSlot(current: NativeSidebarRows | null, next: NativeSidebarRows): boolean {
  if (!current) return true;
  return (
    (!current.online && Boolean(next.online)) ||
    (!current.offline && Boolean(next.offline)) ||
    (!current.link && Boolean(next.link))
  );
}

function watchSidebar(): () => void {
  const owners = new Map<ReactFiber, NativeSidebarSnapshot>();
  let active: NativeSidebarSnapshot | undefined;
  const identifySource = createObjectId();
  return watchReactComponents<
    Record<string, unknown>,
    {
      following: NativeFollowing;
      observer: NativeFollowingQuery;
      store: NativeSidebarStore;
      templates: NativeSidebarRows | null;
    }
  >({
    filter: 'host',
    hostId: 'sidebar-wrapper',
    identify: (wrapper) => {
      let following: NativeFollowing | null = null;
      findReactComponent((candidate) => {
        if (candidate.type !== 'section') return false;
        following = findNativeFollowing(candidate);
        return following !== null;
      }, wrapper);
      if (!following) return null;

      const resolvedFollowing: NativeFollowing = following;
      const ownerFiber = resolvedFollowing.owner;
      const observer = findNativeFollowingQuery(ownerFiber);
      if (!observer) return null;

      const store = findNativeSidebarStore(ownerFiber);
      if (!store) return null;

      const current = owners.get(ownerFiber) ?? (ownerFiber.alternate && owners.get(ownerFiber.alternate));
      const templates =
        current && hasAllNativeSidebarRows(current.templates)
          ? current.templates
          : findNativeSidebarRows(resolvedFollowing);

      if (current && templates && hasNewTemplateSlot(current.templates, templates)) {
        current.templates = current.templates ? mergeNativeSidebarRows(current.templates, templates) : templates;
        if (current === active) publishSidebar({ templates: current.templates });
      }
      return {
        key: `following:${identifySource(observer)}:${identifySource(store)}`,
        data: { following: resolvedFollowing, observer, store, templates },
      };
    },
    hook: (_fiber, { following, observer, store, templates }) => {
      const snapshot: NativeSidebarSnapshot = {
        ...emptySidebarSnapshot,
        following,
        templates,
        expanded: store.getState().state === 'open',
      };

      const query = watchNativeFollowingQuery(observer, (result) => {
        Object.assign(snapshot, result);
        if (active === snapshot) publishSidebar(result);
      });
      snapshot.load = query.load;
      owners.set(following.owner, snapshot);
      active = snapshot;
      publishSidebar(snapshot);

      const stopStore = store.subscribe(() => {
        const expanded = store.getState().state === 'open';
        if (expanded === snapshot.expanded) return;
        snapshot.expanded = expanded;
        if (active === snapshot) publishSidebar({ expanded });
      });

      return (): void => {
        query.stop();
        stopStore();
        if (owners.get(following.owner) === snapshot) owners.delete(following.owner);
        if (active !== snapshot) return;
        active = [...owners.values()].at(-1);
        publishSidebar(active ?? emptySidebarSnapshot);
      };
    },
  });
}

function subscribeSidebar(listener: () => void): () => void {
  sidebarListeners.add(listener);
  stopSidebarWatch ??= watchSidebar();
  return (): void => {
    sidebarListeners.delete(listener);
    if (sidebarListeners.size) return;
    stopSidebarWatch?.();
    stopSidebarWatch = null;
    sidebarSnapshot = emptySidebarSnapshot;
  };
}

export function useNativeSidebar(): NativeSidebarSnapshot {
  return useSyncExternalStore(subscribeSidebar, () => sidebarSnapshot);
}

// --- Mounted Sidebar Channel Rows Store ---

const rowListeners = new Set<() => void>();
let rowsSnapshot: readonly SidebarRowHost[] = [];
let stopRowsWatch: (() => void) | null = null;

function watchSidebarRows(): () => void {
  const rows = new Map<HTMLElement, SidebarRowHost>();
  const identifyRow = createObjectId();
  let queued = false;
  let active = true;

  const publish = (): void => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      if (!active) return;
      rowsSnapshot = [...rows.values()];
      rowListeners.forEach((notify) => notify());
    });
  };

  const stop = watchReactComponents<Record<string, unknown>, SidebarRowHost>({
    prop: 'slug',
    identify: (fiber) => {
      if (typeof fiber.type !== 'function' || !fiber.memoizedProps) return null;
      const channel = readSidebarChannel(fiber.memoizedProps);
      const element = channel && getReactHost(fiber);
      if (!channel || !element) return null;

      const nameFiber = findReactComponent<{ children?: unknown }>(
        (child) =>
          child.type === 'span' &&
          child.memoizedProps?.children === channel.username &&
          child.stateNode instanceof HTMLElement &&
          element.contains(child.stateNode),
        fiber,
      );
      const section =
        typeof fiber.memoizedProps.sectionName === 'string' ? fiber.memoizedProps.sectionName : 'following';
      const nameHost = nameFiber ? getReactHost(nameFiber) : null;
      const id = identifyRow(nameHost ?? element);

      return {
        key: JSON.stringify([id, channel, section]),
        data: { id, element, name: nameHost, channel, fiber },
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
    rowsSnapshot = [];
  };
}

export function subscribeSidebarRows(listener: () => void): () => void {
  rowListeners.add(listener);
  stopRowsWatch ??= watchSidebarRows();
  return (): void => {
    rowListeners.delete(listener);
    if (rowListeners.size) return;
    stopRowsWatch?.();
    stopRowsWatch = null;
  };
}

export function getSidebarRowsSnapshot(): readonly SidebarRowHost[] {
  return rowsSnapshot;
}

export function useSidebarRows(): readonly SidebarRowHost[] {
  return useSyncExternalStore(subscribeSidebarRows, getSidebarRowsSnapshot);
}

// --- Ephemeral Sidebar UI Preferences ---

const preferenceListeners = new Set<() => void>();
let preferences: SidebarPreferences = { tab: 'online', ascending: false, searchQuery: '' };

function updatePreferences(next: Partial<SidebarPreferences>): void {
  if (
    (next.tab === undefined || next.tab === preferences.tab) &&
    (next.ascending === undefined || next.ascending === preferences.ascending) &&
    (next.searchQuery === undefined || next.searchQuery === preferences.searchQuery)
  ) {
    return;
  }
  preferences = { ...preferences, ...next };
  preferenceListeners.forEach((notify) => notify());
}

export function setSidebarTab(tab: SidebarTab): void {
  updatePreferences({ tab });
}

export function toggleSidebarSort(): void {
  updatePreferences({ ascending: !preferences.ascending });
}

export function setSidebarSearchQuery(searchQuery: string): void {
  updatePreferences({ searchQuery });
}

function subscribePreferences(listener: () => void): () => void {
  preferenceListeners.add(listener);
  return (): void => {
    preferenceListeners.delete(listener);
  };
}

export function useSidebarPreferences(): SidebarPreferences {
  return useSyncExternalStore(subscribePreferences, () => preferences);
}

// --- Sidebar Initial Reveal Gate ---

let readyGateConsumers = 0;
let stopReadyGate: (() => void) | null = null;

function startSidebarReadyGate(): () => void {
  const root = document.documentElement;
  const revealed = new WeakSet<HTMLElement>();
  root.setAttribute('data-zenx-sidebar-pending', '');

  const clearPending = (): void => {
    root.removeAttribute('data-zenx-sidebar-pending');
  };
  const fallbackTimer = window.setTimeout(clearPending, ReadyFallbackMs);

  const stop = watchReactComponents<Record<string, unknown>, HTMLElement>({
    filter: 'host',
    hostId: 'sidebar-wrapper',
    identify: (fiber) => {
      const wrapper = fiber.stateNode;
      if (!(wrapper instanceof HTMLElement)) return null;
      let host: HTMLElement | null = null;
      for (let child = wrapper.firstElementChild; child; child = child.nextElementSibling) {
        if (child instanceof HTMLElement && child.classList.contains('no-scrollbar')) {
          host = child;
          break;
        }
      }
      if (!host) return null;
      if (revealed.has(host)) return { key: 'ready', data: host };

      const hostFiber = getReactFiber(host) ?? fiber;
      const hasSkeleton = findReactComponent<{ className?: string }>(
        (child) =>
          typeof child.memoizedProps?.className === 'string' &&
          child.memoizedProps.className.split(' ').includes('animate-pulse'),
        hostFiber,
      );
      if (hasSkeleton) return null;

      const following = findReactComponent<{ enabled?: boolean }>(
        (child) =>
          typeof child.type === 'function' &&
          child.memoizedProps?.enabled !== false &&
          findNativeFollowingQuery(child) !== null,
        hostFiber,
      );
      if (following) {
        const hasEnhancedFeature = EnhancedSidebarSettingIds.some((id) => readModuleSetting(id) === true);
        if (
          hasEnhancedFeature &&
          !findReactComponent<{ 'data-zenx-sidebar-view-ready'?: string }>(
            (child) => child.memoizedProps?.['data-zenx-sidebar-view-ready'] === '',
            hostFiber,
          )
        ) {
          return null;
        }
      }
      return { key: 'ready', data: host };
    },
    hook: (_fiber, host) => {
      revealed.add(host);
      host.setAttribute('data-zenx-sidebar-ready', '');
      clearPending();
      return (): void => {
        if (host.isConnected) return;
        revealed.delete(host);
        host.removeAttribute('data-zenx-sidebar-ready');
      };
    },
  });

  return (): void => {
    window.clearTimeout(fallbackTimer);
    clearPending();
    stop();
  };
}

export function acquireSidebarReadyGate(): () => void {
  readyGateConsumers += 1;
  stopReadyGate ??= startSidebarReadyGate();
  let released = false;
  return (): void => {
    if (released) return;
    released = true;
    readyGateConsumers -= 1;
    if (readyGateConsumers > 0) return;
    stopReadyGate?.();
    stopReadyGate = null;
  };
}
