import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { startAutoExpandFollowing } from '~/modules/sidebars/sidebar-auto-expand-following/autoExpandFollowing';

export const ModuleId = 'auto-expand-following';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Layout, 'Sidebar'],
  label: 'Auto Expand Following',
  description: 'Shows all followed channels when you load Kick. You can still show fewer yourself.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? startAutoExpandFollowing() : undefined),
});
