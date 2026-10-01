import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { startVodHoldToSpeed } from '~/modules/vod-hold-to-speed/vodHoldToSpeed';

import { setVodHoldSpeed } from '~/modules/vod-hold-to-speed/useVodHoldSpeed';

export const Modules = {
  'vod-hold-to-speed': DefineModule('TOGGLE', {
    category: [Categorys.Video, 'VODs'],
    label: 'Hold to Speed Up',
    description: 'Hold Left Click to temporarily Speed Up VOD.',
    defaultValue: false,
    effect: (enabled): (() => void) | undefined => (enabled ? startVodHoldToSpeed() : undefined),
  }),
  'vod-hold-to-speed-rate': DefineModule('SLIDER', {
    category: [Categorys.Video, 'VODs'],
    label: 'Hold Speed',
    description: 'Sets the temporary speed while holding Left Click.',
    defaultValue: 2,
    disabledIf: { setting: 'vod-hold-to-speed', equals: false },
    options: { min: 1.25, max: 2, step: 0.05, unit: '×' },
    effect: (rate): void => setVodHoldSpeed(rate),
  }),
};
