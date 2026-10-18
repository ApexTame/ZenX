import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { initializeSidebar } from '~/modules/sidebars/sidebarLoading';
import { toggleRootAppearance } from '~/store/rootAppearance';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Layout, 'Sidebar'],
  label: 'Compact Sidebar',
  description: 'Use compact channel rows in the sidebar.',
  defaultValue: false,
  effect: (enabled) => {
    toggleRootAppearance('zenx-compact-sidebar', enabled);
    return initializeSidebar();
  },
});
