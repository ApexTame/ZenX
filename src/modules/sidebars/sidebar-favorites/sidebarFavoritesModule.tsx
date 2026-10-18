import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountSidebar } from '~/modules/sidebars/mountSidebar';
import { SidebarFavoritesEditor } from '~/modules/sidebars/sidebar-favorites/components/SidebarFavoritesEditor';
import { hasSidebarFavorites, subscribeSidebarFavorites } from '~/modules/sidebars/sidebar-favorites/sidebarFavorites';

export const Modules = {
  'sidebar-favorites': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Sidebar'],
    label: 'Sidebar Favorites & Groups',
    description: 'Pin sidebar channels and arrange your favorites.',
    defaultValue: false,
    effect: (enabled): (() => void) | undefined => (enabled ? mountSidebar('favorites') : undefined),
  }),
  'sidebar-favorites-editor': DefineModule('EDITOR', {
    category: [Categorys.Layout, 'Sidebar'],
    label: 'Manage Sidebar Favorites & Groups',
    description: 'Add channels, organize groups and choose their order.',
    editor: SidebarFavoritesEditor,
    hasData: hasSidebarFavorites,
    subscribe: subscribeSidebarFavorites,
  }),
};
