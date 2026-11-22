import { useEffect, useMemo } from 'react';
import { useModuleSetting } from '~/composables/useModuleSetting';
import { useNativeSidebar } from '~/modules/layout/sidebars/useNativeSidebar';
import { useNativeSidebarRenderer } from '~/modules/layout/sidebars/useNativeSidebarRenderer';
import { setSidebarTab, useSidebarPreferences } from '~/modules/layout/sidebars/sidebarState';
import { useSidebarFavorites } from '~/modules/layout/sidebars/sidebar-favorites/useSidebarFavorites';
import { useSidebarFavoriteChannels } from '~/modules/layout/sidebars/sidebar-favorites/useSidebarFavoriteChannels';
import { SidebarFavorites } from '~/modules/layout/sidebars/sidebar-favorites/components/SidebarFavorites';
import type { SidebarView } from '~/modules/layout/sidebars/components/NativeSidebarView';
import type { SidebarFavorite } from '~/modules/layout/sidebars/sidebar-favorites/sidebarFavorites';

const noFavorites: SidebarFavorite[] = [];

export function Sidebar(): React.JSX.Element | null {
  const native = useNativeSidebar();
  const preferences = useSidebarPreferences();
  const favorites = useSidebarFavorites();
  const tabs = useModuleSetting('sidebar-online-offline') === true;
  const sort = useModuleSetting('sidebar-viewer-sort') === true;
  const autoExpand = useModuleSetting('auto-expand-following') === true;
  const pinned = useModuleSetting('sidebar-favorites') === true;
  const pinnedSlugs = useMemo(
    () => (pinned ? new Set(favorites.channels.map(({ slug }) => slug)) : null),
    [pinned, favorites.channels],
  );
  const onlineUnavailable =
    tabs &&
    native.complete &&
    !native.channels.some((channel) => channel.isLive && !pinnedSlugs?.has(channel.channelSlug));
  const { channels: favoriteChannels, error: favoriteError } = useSidebarFavoriteChannels(
    pinned ? favorites.channels : noFavorites,
    native.channels,
    native.complete || native.error,
  );
  const loadAll = tabs || sort || autoExpand || pinned || preferences.searching;
  const { load } = native;

  useEffect(() => {
    if (loadAll) load();
  }, [loadAll, load]);

  useEffect(() => {
    if (onlineUnavailable) setSidebarTab('offline');
  }, [onlineUnavailable]);

  const view = useMemo(
    (): SidebarView => ({
      ...native,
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
  useNativeSidebarRenderer(native.following, view);
  return pinned ? <SidebarFavorites /> : null;
}
