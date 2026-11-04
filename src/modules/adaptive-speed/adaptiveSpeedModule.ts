import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { startAdaptiveSpeed } from '~/modules/adaptive-speed/adaptiveSpeed';
import {
  adaptiveSpeedStrengthSettingId,
  defaultAdaptiveSpeedStrength,
} from '~/modules/adaptive-speed/adaptiveSpeedSettings';

export const Modules = {
  'adaptive-speed': DefineModule('TOGGLE', {
    category: [Categorys.Video, 'Player'],
    label: 'Adaptive Speed',
    description: 'Reduces delay while watching live streams.',
    defaultValue: false,
    effect: (enabled): (() => void) | undefined => (enabled ? startAdaptiveSpeed() : undefined),
  }),
  [adaptiveSpeedStrengthSettingId]: DefineModule('SLIDER', {
    category: [Categorys.Video, 'Player'],
    label: 'Adaptive Speed Strength',
    description: 'Sets the maximum catch-up speed.',
    defaultValue: defaultAdaptiveSpeedStrength,
    options: { min: 1.25, max: 2, step: 0.25, unit: '×' },
    disabledIf: { setting: 'adaptive-speed', equals: false },
  }),
};
