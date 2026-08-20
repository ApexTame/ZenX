import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { showHiddenViewerCount } from '~/modules/show-hidden-viewer-count/showHiddenViewerCount';

export const ModuleId = 'show-hidden-viewer-count';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.General, 'Layout'],
  label: 'Show Hidden Viewer Count',
  description: 'Restore the live viewer count when a streamer hides it on Kick.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? showHiddenViewerCount() : undefined),
});
