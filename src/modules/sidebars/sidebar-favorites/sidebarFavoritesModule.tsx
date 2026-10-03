import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountComponent } from '~/modules/mountComponent';
import { SidebarFavorites } from '~/modules/sidebars/sidebar-favorites/components/SidebarFavorites';
import { SidebarFavoritesEditor } from '~/modules/sidebars/sidebar-favorites/components/SidebarFavoritesEditor';
import { hasSidebarFavorites, subscribeSidebarFavorites } from '~/modules/sidebars/sidebar-favorites/sidebarFavorites';

export const Modules = {
  'sidebar-favorites': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Sidebar'],
    label: 'Sidebar Favorites & Groups',
    description: 'Pin channels beside their names and keep favorites in your chosen order.',
    defaultValue: false,
    effect: (enabled): (() => void) | undefined =>
      enabled ? mountComponent(null, <SidebarFavorites />).unmount : undefined,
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
