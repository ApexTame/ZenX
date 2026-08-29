import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { mountSidebarStreamPreview } from '~/modules/sidebar-stream-preview/mountSidebarStreamPreview';

export const ModuleId = 'sidebar-stream-preview';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Layout, 'Sidebar'],
  label: 'Sidebar Stream Previews',
  description: 'Shows a live stream preview when hovering over sidebar channels.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? mountSidebarStreamPreview() : undefined),
});
