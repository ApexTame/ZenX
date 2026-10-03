import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountSidebarFollowingSearch } from '~/modules/sidebars/sidebar-following-tools/mountSidebarFollowingSearch';

export const ModuleId = 'sidebar-following-tools';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Layout, 'Sidebar'],
  label: 'Following Search',
  description: 'Search followed channels. Press Ctrl + Shift + F to focus.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? mountSidebarFollowingSearch() : undefined),
});
