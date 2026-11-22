import { defineModule, select } from '~/modules/moduleDefinition';
import { startActionOnClick } from '~/modules/video/action-on-click/actionOnClick';

export default defineModule(
  'action-on-click',
  ['Video', 'Controls'],
  select({
    label: 'Action on Click',
    description: 'Choose what clicking the video does.',
    defaultValue: 'disabled',
    options: [
      { label: 'Disabled', value: 'disabled', description: 'Keep Kick’s normal player click behavior.' },
      { label: 'Pause / Play', value: 'pause-play', description: 'Pause or resume when you click the video.' },
      { label: 'Mute / Unmute', value: 'mute-unmute', description: 'Toggle sound when you click the video.' },
    ],
    effect: (value) => (value === 'pause-play' || value === 'mute-unmute' ? startActionOnClick(value) : undefined),
  }),
);
