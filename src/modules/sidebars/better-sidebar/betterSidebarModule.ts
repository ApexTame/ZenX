import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountBetterSidebar } from '~/modules/sidebars/better-sidebar/mountBetterSidebar';

export const ModuleId = 'better-sidebar';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Layout, 'Sidebar'],
  label: 'Better Sidebar',
  description: 'Sort followed channels by viewers with a compact sidebar layout.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? mountBetterSidebar() : undefined),
});
