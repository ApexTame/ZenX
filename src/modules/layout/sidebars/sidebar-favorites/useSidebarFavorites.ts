import { useMemo } from 'react';
import { useModuleSetting } from '~/composables/useModuleSetting';
import {
  parseSidebarFavorites,
  SidebarFavoritesSettingId,
} from '~/modules/layout/sidebars/sidebar-favorites/sidebarFavorites';

export function useSidebarFavorites() {
  const value = useModuleSetting(SidebarFavoritesSettingId);
  return useMemo(() => parseSidebarFavorites(value), [value]);
}
