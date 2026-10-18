import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountSidebar } from '~/modules/sidebars/mountSidebar';

export const Modules = {
  'sidebar-online-offline': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Sidebar'],
    label: 'Online/Offline Tabs',
    description: 'Separate followed channels into Online and Offline tabs.',
    defaultValue: false,
    effect: (enabled): (() => void) | undefined => (enabled ? mountSidebar('tabs') : undefined),
  }),
  'sidebar-viewer-sort': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Sidebar'],
    label: 'Sidebar Viewer Sorting',
    description: 'Sort followed channels by viewer count.',
    defaultValue: false,
    effect: (enabled): (() => void) | undefined => (enabled ? mountSidebar('sort') : undefined),
  }),
};
