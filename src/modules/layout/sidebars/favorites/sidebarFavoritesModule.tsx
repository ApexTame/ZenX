import { defineModule, editor } from '~/modules/moduleDefinition';
import { FavoritesEditor } from '~/modules/layout/sidebars/favorites/components/FavoritesEditor';
import { hasSidebarFavorites, subscribeSidebarFavorites } from '~/modules/layout/sidebars/favorites/favoritesStore';
import { acquireSidebarFeature } from '~/modules/layout/sidebars/following/sidebarCoordinator';

export default defineModule('sidebar-favorites', ['Layout', 'Sidebar'], {
  label: 'Sidebar Favorites & Groups',
  description: 'Pin sidebar channels and arrange your favorites.',
  start: () => acquireSidebarFeature('favorites'),
  children: {
    'sidebar-favorites-editor': editor({
      label: 'Manage Sidebar Favorites & Groups',
      description: 'Add channels, organize groups and choose their order.',
      placement: 'inline',
      editor: FavoritesEditor,
      hasData: hasSidebarFavorites,
      subscribe: subscribeSidebarFavorites,
    }),
  },
});
