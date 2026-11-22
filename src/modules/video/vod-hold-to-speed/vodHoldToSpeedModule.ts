import { defineModule, slider } from '~/modules/moduleDefinition';
import { setVodHoldSpeed } from '~/modules/video/vod-hold-to-speed/useVodHoldSpeed';
import { startVodHoldToSpeed } from '~/modules/video/vod-hold-to-speed/vodHoldToSpeed';

export default defineModule('vod-hold-to-speed', ['Video', 'VODs & Clips'], {
  label: 'Hold to Speed Up',
  description: 'Hold Left Click to temporarily Speed Up VOD.',
  start: startVodHoldToSpeed,
  children: {
    'vod-hold-to-speed-rate': slider({
      label: 'Hold Speed',
      description: 'Sets the temporary speed while holding Left Click.',
      defaultValue: 2,
      min: 1.25,
      max: 2,
      step: 0.05,
      unit: '×',
      effect: setVodHoldSpeed,
    }),
  },
});
