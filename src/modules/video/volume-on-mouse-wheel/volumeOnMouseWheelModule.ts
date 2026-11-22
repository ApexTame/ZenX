import { defineModule, slider } from '~/modules/moduleDefinition';
import { startVolumeOnMouseWheel } from '~/modules/video/volume-on-mouse-wheel/volumeOnMouseWheel';

export default defineModule('volume-on-mouse-wheel', ['Video', 'Controls'], {
  label: 'Volume on Mouse Wheel',
  description: 'Adjusts player volume by scrolling over the player surface.',
  start: startVolumeOnMouseWheel,
  children: {
    'volume-on-mouse-wheel-step': slider({
      label: 'Player Volume Step',
      description: 'Sets how much the player volume changes per wheel input.',
      defaultValue: 5,
      min: 1,
      max: 10,
      step: 1,
      unit: '%',
    }),
  },
});
