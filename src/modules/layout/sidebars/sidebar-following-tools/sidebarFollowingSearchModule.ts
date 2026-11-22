import { defineModule } from '~/modules/moduleDefinition';
import { mountSidebarFollowingSearch } from '~/modules/layout/sidebars/sidebar-following-tools/mountSidebarFollowingSearch';

export default defineModule('sidebar-following-tools', ['Layout', 'Sidebar'], {
  label: 'Following Search',
  description: 'Search followed channels. Press Ctrl + Shift + F to focus.',
  start: mountSidebarFollowingSearch,
});
