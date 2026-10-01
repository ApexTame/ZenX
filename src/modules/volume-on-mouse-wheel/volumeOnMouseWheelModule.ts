import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { startVolumeOnMouseWheel } from '~/modules/volume-on-mouse-wheel/volumeOnMouseWheel';

import { setVolumeStep } from '~/modules/volume-on-mouse-wheel/useWheelVolume';

export const Modules = {
  'volume-on-mouse-wheel': DefineModule('TOGGLE', {
    category: [Categorys.Video, 'Player'],
    label: 'Volume on Mouse Wheel',
    description: 'Adjusts player volume by scrolling over the player surface.',
    defaultValue: false,
    effect: (enabled): (() => void) | undefined => (enabled ? startVolumeOnMouseWheel() : undefined),
  }),
  'volume-on-mouse-wheel-step': DefineModule('SLIDER', {
    category: [Categorys.Video, 'Player'],
    label: 'Player Volume Step',
    description: 'Sets how much the player volume changes per wheel input.',
    defaultValue: 5,
    disabledIf: { setting: 'volume-on-mouse-wheel', equals: false },
    options: { min: 1, max: 10, step: 1, unit: '%' },
    effect: (step): void => setVolumeStep(step),
  }),
};
