import { useEffect, useMemo } from 'react';
import { useToggleSetting } from '~/composables/useModuleSetting';
import { useNativeSidebar } from '~/modules/layout/sidebars/useNativeSidebar';
import { useNativeSidebarRenderer } from '~/modules/layout/sidebars/useNativeSidebarRenderer';
import { useSidebarPreferences } from '~/modules/layout/sidebars/sidebarState';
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
  const tabs = useToggleSetting('sidebar-online-offline');
  const sort = useToggleSetting('sidebar-viewer-sort');
  const autoExpand = useToggleSetting('auto-expand-following');
  const pinned = useToggleSetting('sidebar-favorites');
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
  const loadAll = tabs || sort || autoExpand || pinned || Boolean(preferences.searchQuery);
  const { load } = native;

  useEffect(() => {
    if (loadAll) load();
  }, [loadAll, load]);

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
