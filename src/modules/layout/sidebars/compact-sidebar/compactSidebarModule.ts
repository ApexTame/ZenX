import { defineModule } from '~/modules/moduleDefinition';
import { initializeSidebar } from '~/modules/layout/sidebars/sidebarLoading';
import { toggleRootAppearance } from '~/store/rootAppearance';

export default defineModule('compact-sidebar', ['Layout', 'Sidebar'], {
  label: 'Compact Sidebar',
  description: 'Use compact channel rows in the sidebar.',
  effect: (enabled) => {
    toggleRootAppearance('zenx-compact-sidebar', enabled);
    return initializeSidebar();
  },
});
