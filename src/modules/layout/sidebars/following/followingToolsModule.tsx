import { defineModules, toggle } from '~/modules/moduleDefinition';
import { mountComponent } from '~/modules/mountComponent';
import { FollowingSearchInput } from '~/modules/layout/sidebars/following/components/FollowingSearchInput';
import { acquireSidebarFeature } from '~/modules/layout/sidebars/following/sidebarCoordinator';

export default defineModules(['Layout', 'Sidebar'], {
  'sidebar-online-offline': toggle({
    label: 'Online/Offline Tabs',
    description: 'Separate followed channels into Online and Offline tabs.',
    start: () => acquireSidebarFeature('tabs'),
  }),
  'sidebar-viewer-sort': toggle({
    label: 'Sidebar Viewer Sorting',
    description: 'Sort followed channels by viewer count.',
    start: () => acquireSidebarFeature('sort'),
  }),
  'sidebar-following-tools': toggle({
    label: 'Following Search',
    description: 'Search followed channels. Press Ctrl + Shift + F to focus.',
    start: () => {
      const stopSidebar = acquireSidebarFeature('search');
      const search = mountComponent(document.body, <FollowingSearchInput />);
      return (): void => {
        search.unmount();
        stopSidebar();
      };
    },
  }),
});
