import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountSidebar } from '~/modules/sidebars/mountSidebar';

export const ModuleId = 'auto-expand-following';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Layout, 'Sidebar'],
  label: 'Auto Expand Following',
  description: 'Shows all followed channels when you load Kick.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? mountSidebar('expand') : undefined),
});
