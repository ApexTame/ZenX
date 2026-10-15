import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountFollowingSidebar } from '~/modules/sidebars/sidebar-following-tools/mountFollowingSidebar';

export const Modules = {
  'sidebar-online-offline': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Sidebar'],
    label: 'Online/Offline Tabs',
    description: 'Separate followed channels into Online and Offline tabs.',
    defaultValue: false,
    effect: (enabled): (() => void) | undefined => (enabled ? mountFollowingSidebar('tabs') : undefined),
  }),
  'sidebar-viewer-sort': DefineModule('TOGGLE', {
    category: [Categorys.Layout, 'Sidebar'],
    label: 'Sidebar Viewer Sorting',
    description: 'Sort followed channels by viewer count.',
    defaultValue: false,
    effect: (enabled): (() => void) | undefined => (enabled ? mountFollowingSidebar('sort') : undefined),
  }),
};
