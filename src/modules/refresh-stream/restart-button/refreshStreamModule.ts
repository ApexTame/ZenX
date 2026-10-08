import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountRefreshStreamButton } from '~/modules/refresh-stream/restart-button/mountRefreshStreamButton';

export const ModuleId = 'refresh-stream';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'Player'],
  label: 'Restart Player',
  description: 'Adds a button to restart the player without reloading the page.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? mountRefreshStreamButton() : undefined),
});
