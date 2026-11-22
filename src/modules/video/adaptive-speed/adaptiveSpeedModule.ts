import { defineModule, slider } from '~/modules/moduleDefinition';
import { startAdaptiveSpeed } from '~/modules/video/adaptive-speed/adaptiveSpeed';
import {
  adaptiveSpeedStrengthSettingId,
  defaultAdaptiveSpeedStrength,
} from '~/modules/video/adaptive-speed/adaptiveSpeedSettings';

export default defineModule('adaptive-speed', ['Video', 'Player'], {
  label: 'Adaptive Speed',
  description: 'Reduces delay while watching live streams.',
  start: startAdaptiveSpeed,
  children: {
    [adaptiveSpeedStrengthSettingId]: slider({
      label: 'Adaptive Speed Strength',
      description: 'Sets the maximum catch-up speed.',
      defaultValue: defaultAdaptiveSpeedStrength,
      min: 1.25,
      max: 2,
      step: 0.25,
      unit: '×',
    }),
  },
});
