import { defineModules, toggle } from '~/modules/moduleDefinition';
import { mountSidebar } from '~/modules/layout/sidebars/mountSidebar';

export default defineModules(['Layout', 'Sidebar'], {
  'sidebar-online-offline': toggle({
    label: 'Online/Offline Tabs',
    description: 'Separate followed channels into Online and Offline tabs.',
    start: () => mountSidebar('tabs'),
  }),
  'sidebar-viewer-sort': toggle({
    label: 'Sidebar Viewer Sorting',
    description: 'Sort followed channels by viewer count.',
    start: () => mountSidebar('sort'),
  }),
});
