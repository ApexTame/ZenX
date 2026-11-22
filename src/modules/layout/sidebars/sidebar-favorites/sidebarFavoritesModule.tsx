import { defineModule, editor } from '~/modules/moduleDefinition';
import { mountSidebar } from '~/modules/layout/sidebars/mountSidebar';
import { SidebarFavoritesEditor } from '~/modules/layout/sidebars/sidebar-favorites/components/SidebarFavoritesEditor';
import {
  hasSidebarFavorites,
  subscribeSidebarFavorites,
} from '~/modules/layout/sidebars/sidebar-favorites/sidebarFavorites';

export default defineModule('sidebar-favorites', ['Layout', 'Sidebar'], {
  label: 'Sidebar Favorites & Groups',
  description: 'Pin sidebar channels and arrange your favorites.',
  start: () => mountSidebar('favorites'),
  children: {
    'sidebar-favorites-editor': editor({
      label: 'Manage Sidebar Favorites & Groups',
      description: 'Add channels, organize groups and choose their order.',
      placement: 'inline',
      editor: SidebarFavoritesEditor,
      hasData: hasSidebarFavorites,
      subscribe: subscribeSidebarFavorites,
    }),
  },
});
