import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import { useToggleSetting } from '~/composables/useModuleSetting';
import { patchReactRenderer } from '~/composables/UseReactHook';
import { findNativeFollowingQuery } from '~/modules/layout/sidebars/core/kickSidebar';
import type { NativeFollowing } from '~/modules/layout/sidebars/core/kickSidebar';
import { NativeFollowingView } from '~/modules/layout/sidebars/components/NativeFollowingView';
import type { SidebarView } from '~/modules/layout/sidebars/components/NativeFollowingView';
import {
  setSidebarTab,
  toggleSidebarSort,
  useNativeSidebar,
  useSidebarPreferences,
} from '~/modules/layout/sidebars/core/sidebarStore';
import type { SidebarFavorite } from '~/modules/layout/sidebars/core/sidebarTypes';
import { SidebarPinButtons } from '~/modules/layout/sidebars/favorites/components/SidebarPinButtons';
import {
  toggleSidebarFavoriteGroup,
  useFavoriteChannels,
  useSidebarFavorites,
} from '~/modules/layout/sidebars/favorites/favoritesStore';

const EmptyFavorites: readonly SidebarFavorite[] = [];

function patchFollowingRenderer(following: NativeFollowing) {
  const initialLimit = following.rowLimit();
  let instance: NativeFollowingView | null = null;
  let latestView: SidebarView | null = null;
  let active = true;
  let restoreLimit: (() => void) | null = null;

  const restoreRowLimit = (): void => {
    const restore = restoreLimit;
    restoreLimit = null;
    restore?.();
  };

  const restorePatch = patchReactRenderer(
    following.owner,
    (original) =>
      function (props) {
        const children = original.call(this, props) as ReactNode;
        if (!active) return children;
        return (
          <NativeFollowingView
            key="zenx-sidebar"
            ref={(node) => {
              instance = node;
            }}
            sectionType={following.fiber.elementType}
            container={following.container}
            heading={following.heading}
            body={following.body}
            trailing={following.trailing}
            initialView={latestView}
            initialLimit={initialLimit}
            restoreRowLimit={restoreRowLimit}
            onSelectTab={setSidebarTab}
            onToggleSort={toggleSidebarSort}
            onToggleGroup={toggleSidebarFavoriteGroup}
            onSetLimit={following.setRowLimit}
            onRetry={() => latestView?.retry()}
          >
            {children}
          </NativeFollowingView>
        );
      },
  );

  // During initial load Kick's query triggers the next render; already-loaded lists need one refresh.
  if (findNativeFollowingQuery(following.owner)?.getCurrentResult().isSuccess) {
    following.refresh((restore) => {
      restoreLimit = restore;
    });
  }

  return {
    update: (next: SidebarView): void => {
      latestView = next;
      instance?.update(next);
    },
    dispose: (): void => {
      active = false;
      restorePatch();
      restoreRowLimit();
      instance?.dispose();
      instance = null;
    },
  };
}

export function SidebarRuntime(): React.JSX.Element | null {
  const native = useNativeSidebar();
  const preferences = useSidebarPreferences();
  const favorites = useSidebarFavorites();
  const tabs = useToggleSetting('sidebar-online-offline');
  const sort = useToggleSetting('sidebar-viewer-sort');
  const autoExpand = useToggleSetting('auto-expand-following');
  const pinned = useToggleSetting('sidebar-favorites');
  const showHiddenViewerCounts = useToggleSetting('show-hidden-viewer-count');

  const channels = useMemo(
    () =>
      showHiddenViewerCounts
        ? native.channels.map((channel) => (channel.showViewerCount ? channel : { ...channel, showViewerCount: true }))
        : native.channels,
    [native.channels, showHiddenViewerCounts],
  );

  const pinnedSlugs = useMemo(
    () => (pinned ? new Set(favorites.channels.map(({ slug }) => slug)) : null),
    [pinned, favorites.channels],
  );
  const onlineUnavailable =
    tabs && native.complete && !channels.some((channel) => channel.isLive && !pinnedSlugs?.has(channel.channelSlug));

  const { channels: rawFavoriteChannels, error: favoriteError } = useFavoriteChannels(
    pinned ? favorites.channels : EmptyFavorites,
    channels,
    native.complete || native.error,
  );
  const favoriteChannels = useMemo(() => {
    if (!showHiddenViewerCounts) return rawFavoriteChannels;
    return new Map(
      [...rawFavoriteChannels.entries()].map(([slug, channel]) => [
        slug,
        channel.showViewerCount ? channel : { ...channel, showViewerCount: true },
      ]),
    );
  }, [rawFavoriteChannels, showHiddenViewerCounts]);

  const shouldLoadAll = tabs || sort || autoExpand || pinned || Boolean(preferences.searchQuery);
  const { load } = native;
  useEffect(() => {
    if (shouldLoadAll) load();
  }, [shouldLoadAll, load]);

  const view = useMemo(
    (): SidebarView => ({
      ...native,
      channels,
      ...preferences,
      tab: onlineUnavailable ? 'offline' : preferences.tab,
      tabs,
      sort,
      autoExpand,
      retry: native.load,
      favorites: pinned ? { settings: favorites, channels: favoriteChannels, error: favoriteError } : null,
    }),
    [
      native,
      channels,
      preferences,
      onlineUnavailable,
      tabs,
      sort,
      autoExpand,
      pinned,
      favorites,
      favoriteChannels,
      favoriteError,
    ],
  );

  const renderer = useRef<ReturnType<typeof patchFollowingRenderer> | null>(null);
  useLayoutEffect(() => {
    if (!native.following) return;
    const mount = patchFollowingRenderer(native.following);
    renderer.current = mount;
    return (): void => {
      mount.dispose();
      if (renderer.current === mount) renderer.current = null;
    };
  }, [native.following]);

  useLayoutEffect(() => {
    renderer.current?.update(view);
  }, [view, native.following]);

  return pinned ? <SidebarPinButtons /> : null;
}
