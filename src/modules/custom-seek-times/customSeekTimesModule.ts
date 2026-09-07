import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { startCustomSeekTimes } from '~/modules/custom-seek-times/customSeekTimes';

export const ModuleId = 'custom-seek-times';

export const Module = DefineModule('SLIDER', {
  category: [Categorys.Video, 'VODs'],
  label: 'Custom Seek Times',
  description: 'Sets how far the arrow keys skip in VODs.',
  defaultValue: 10,
  options: { min: 5, max: 60, step: 5, unit: 's' },
  effect: (seconds): (() => void) => startCustomSeekTimes(seconds),
});
