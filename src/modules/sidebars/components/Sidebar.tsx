import { useEffect, useMemo } from 'react';
import { useModuleSetting } from '~/composables/useModuleSetting';
import { useNativeSidebar } from '~/modules/sidebars/useNativeSidebar';
import { useNativeSidebarRenderer } from '~/modules/sidebars/useNativeSidebarRenderer';
import { useSidebarPreferences } from '~/modules/sidebars/sidebarState';
import { useSidebarFavorites } from '~/modules/sidebars/sidebar-favorites/useSidebarFavorites';
import { useSidebarFavoriteChannels } from '~/modules/sidebars/sidebar-favorites/useSidebarFavoriteChannels';
import { SidebarFavorites } from '~/modules/sidebars/sidebar-favorites/components/SidebarFavorites';
import type { SidebarView } from '~/modules/sidebars/components/NativeSidebarView';
import type { SidebarFavorite } from '~/modules/sidebars/sidebar-favorites/sidebarFavorites';

const noFavorites: SidebarFavorite[] = [];

export function Sidebar(): React.JSX.Element | null {
  const native = useNativeSidebar();
  const preferences = useSidebarPreferences();
  const favorites = useSidebarFavorites();
  const tabs = useModuleSetting('sidebar-online-offline') === true;
  const sort = useModuleSetting('sidebar-viewer-sort') === true;
  const autoExpand = useModuleSetting('auto-expand-following') === true;
  const pinned = useModuleSetting('sidebar-favorites') === true;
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

  const view = useMemo(
    (): SidebarView => ({
      ...native,
      ...preferences,
      tabs,
      sort,
      autoExpand,
      retry: native.load,
      favorites: pinned ? { settings: favorites, channels: favoriteChannels, error: favoriteError } : null,
    }),
    [native, preferences, tabs, sort, autoExpand, pinned, favorites, favoriteChannels, favoriteError],
  );
  useNativeSidebarRenderer(native.following, view);
  return pinned ? <SidebarFavorites /> : null;
}
