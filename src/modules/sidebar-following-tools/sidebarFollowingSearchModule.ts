import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { mountSidebarFollowingSearch } from '~/modules/sidebar-following-tools/mountSidebarFollowingSearch';

export const ModuleId = 'sidebar-following-tools';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Layout, 'Sidebar'],
  label: 'Following Search',
  description: "Adds a followed channel search row under Kick's sidebar navigation.",
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? mountSidebarFollowingSearch() : undefined),
});
