import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { autoRestartDelaySettingId, startAutoRestart } from '~/modules/refresh-stream/auto-restart/autoRestart';

export const Modules = {
  'auto-restart-player': DefineModule('TOGGLE', {
    category: [Categorys.Video, 'Player'],
    label: 'Auto Restart Player',
    description: 'Restarts live streams that fall too far behind.',
    defaultValue: false,
    effect: (enabled): (() => void) | undefined => (enabled ? startAutoRestart() : undefined),
  }),
  [autoRestartDelaySettingId]: DefineModule('SLIDER', {
    category: [Categorys.Video, 'Player'],
    label: 'Auto Restart Delay',
    description: 'Sets the stream delay that triggers a restart.',
    defaultValue: 10,
    options: { min: 5, max: 60, step: 1, unit: 's' },
    disabledIf: { setting: 'auto-restart-player', equals: false },
  }),
};
