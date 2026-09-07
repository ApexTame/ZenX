import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { showHiddenViewerCount } from '~/modules/show-hidden-viewer-count/showHiddenViewerCount';

export const ModuleId = 'show-hidden-viewer-count';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Layout, 'Sidebar'],
  label: 'Show Hidden Viewer Count',
  description: 'Shows viewer counts hidden by streamers.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? showHiddenViewerCount() : undefined),
});
