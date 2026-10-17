import type { ReactNode } from 'react';
import { findReactComponent, patchReactRenderer, watchReactComponents } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import { readModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import { findNativeFollowing, findNativeSidebar } from '~/modules/sidebars/nativeSidebar';
import type { NativeFollowing, NativeSidebar } from '~/modules/sidebars/nativeSidebar';
import { NativeFollowingSidebar } from '~/modules/sidebars/sidebar-following-tools/components/NativeFollowingSidebar';
import type { FollowingSidebarView } from '~/modules/sidebars/sidebar-following-tools/components/NativeFollowingSidebar';
import { findNativeSidebarStore } from '~/modules/sidebars/sidebar-following-tools/nativeSidebarStore';
import type { NativeSidebarStore } from '~/modules/sidebars/sidebar-following-tools/nativeSidebarStore';
import {
  findNativeFollowingQuery,
  watchNativeFollowingQuery,
} from '~/modules/sidebars/sidebar-following-tools/nativeFollowingQuery';
import type { NativeFollowingQuery } from '~/modules/sidebars/sidebar-following-tools/nativeFollowingQuery';
import {
  parseSidebarFavorites,
  SidebarFavoritesSettingId,
} from '~/modules/sidebars/sidebar-favorites/sidebarFavorites';

type SidebarFeature = 'tabs' | 'sort';
interface FollowingTemplate {
  current: NativeSidebar | null;
  update: (() => void) | null;
}
const features = new Set<SidebarFeature>();
const updates = new Set<() => void>();
const preferences = { tab: 'online' as FollowingSidebarView['tab'], ascending: false };
let stopSidebar: (() => void) | null = null;

function pinnedChannels(): Set<string> {
  return new Set(
    readModuleSetting('sidebar-favorites') === true
      ? parseSidebarFavorites(readModuleSetting(SidebarFavoritesSettingId)).channels.map(({ slug }) => slug)
      : [],
  );
}

function watchFollowingSidebar(): () => void {
  const templates = new WeakMap<ReactFiber, FollowingTemplate>();
  const stopWatching = watchReactComponents<
    { enabled?: boolean },
    {
      sidebar: NativeFollowing;
      template: FollowingTemplate;
      store: NativeSidebarStore;
      observer: NativeFollowingQuery;
    }
  >({
    identify: (fiber) => {
      if (typeof fiber.type !== 'function' || fiber.memoizedProps?.enabled !== true) return null;
      const section = findReactComponent((child) => child.type === 'section', fiber);
      if (!section) return null;
      const following = findNativeFollowing(section);
      if (following?.owner !== fiber) return null;
      const template = templates.get(fiber) ??
        (fiber.alternate && templates.get(fiber.alternate)) ?? {
          current: null,
          update: null,
        };
      templates.set(fiber, template);
      const native = findNativeSidebar(section);
      if (native) {
        const firstTemplate = !template.current;
        template.current = native;
        if (firstTemplate) template.update?.();
      }
      const store = findNativeSidebarStore(fiber);
      const observer = findNativeFollowingQuery(fiber);
      return store && observer
        ? {
            key: 'following',
            data: { sidebar: following, template, store, observer },
          }
        : null;
    },
    hook: (_fiber, { sidebar, template, store, observer }) => {
      const instanceKey = crypto.randomUUID();
      const state = {
        component: null as NativeFollowingSidebar | null,
        active: true,
        restoreLimit: null as (() => void) | null,
        view: {
          channels: [],
          complete: false,
          error: false,
          tabs: features.has('tabs'),
          sort: features.has('sort'),
          ...preferences,
          pinned: pinnedChannels(),
        } as FollowingSidebarView,
      };
      const update = (): void => {
        state.view = {
          ...state.view,
          tabs: features.has('tabs'),
          sort: features.has('sort'),
          ...preferences,
          pinned: pinnedChannels(),
        };
        state.component?.setState({ view: state.view });
      };
      updates.add(update);
      template.update = update;
      const query = watchNativeFollowingQuery(observer, (snapshot) => {
        state.view = { ...state.view, ...snapshot };
        update();
      });
      const restoreRowLimit = (): void => {
        const restore = state.restoreLimit;
        state.restoreLimit = null;
        restore?.();
      };
      const restore = patchReactRenderer(
        sidebar.owner,
        (original) =>
          function (props) {
            const children = original.call(this, props) as ReactNode;
            if (!state.active) return children;
            return (
              <NativeFollowingSidebar
                key={instanceKey}
                ref={(instance) => {
                  state.component = instance;
                }}
                containerType={sidebar.fiber.elementType}
                getTemplate={() => template.current}
                sidebarStore={store}
                initialView={state.view}
                followingSearchActive={false}
                rowLimit={sidebar.rowLimit()}
                restoreRowLimit={restoreRowLimit}
                onSelectTab={(tab) => {
                  preferences.tab = tab;
                  updates.forEach((publish) => publish());
                }}
                onToggleSort={() => {
                  preferences.ascending = !preferences.ascending;
                  updates.forEach((publish) => publish());
                }}
                onRetry={query.load}
              >
                {children}
              </NativeFollowingSidebar>
            );
          },
      );
      sidebar.refresh((restore) => {
        state.restoreLimit = restore;
      });
      query.load();
      return (): void => {
        state.active = false;
        updates.delete(update);
        template.update = null;
        query.stop();
        state.component?.dispose();
        restore();
        restoreRowLimit();
      };
    },
  });
  const publish = (): void => updates.forEach((update) => update());
  const stopFavorites = subscribeModuleSetting('sidebar-favorites', publish);
  const stopPins = subscribeModuleSetting(SidebarFavoritesSettingId, publish);
  return (): void => {
    stopWatching();
    stopFavorites();
    stopPins();
  };
}

export function mountFollowingSidebar(feature: SidebarFeature): () => void {
  features.add(feature);
  stopSidebar ??= watchFollowingSidebar();
  updates.forEach((update) => update());
  return (): void => {
    features.delete(feature);
    if (features.size) updates.forEach((update) => update());
    else {
      stopSidebar?.();
      stopSidebar = null;
    }
  };
}
