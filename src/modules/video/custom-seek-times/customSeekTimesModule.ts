import { defineModule, slider } from '~/modules/moduleDefinition';
import { startCustomSeekTimes } from '~/modules/video/custom-seek-times/customSeekTimes';

export default defineModule(
  'custom-seek-times',
  ['Video', 'VODs & Clips'],
  slider({
    label: 'Custom Seek Times',
    description: 'Sets how far the arrow keys skip in VODs.',
    defaultValue: 10,
    min: 5,
    max: 60,
    step: 5,
    unit: 's',
    effect: startCustomSeekTimes,
  }),
);
