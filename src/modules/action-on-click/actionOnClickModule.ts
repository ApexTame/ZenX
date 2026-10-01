import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { startActionOnClick } from '~/modules/action-on-click/actionOnClick';

export const ModuleId = 'action-on-click';

export const Module = DefineModule('SELECT', {
  category: [Categorys.Video, 'Player'],
  label: 'Action on Click',
  description: 'Choose what clicking the video does.',
  defaultValue: 'disabled',
  options: [
    { label: 'Disabled', value: 'disabled', description: 'Keep Kick’s normal player click behavior.' },
    { label: 'Pause / Play', value: 'pause-play', description: 'Pause or resume when you click the video.' },
    { label: 'Mute / Unmute', value: 'mute-unmute', description: 'Toggle sound when you click the video.' },
  ],
  effect: (value): (() => void) | undefined => {
    if (value === 'pause-play' || value === 'mute-unmute') return startActionOnClick(value);
    return undefined;
  },
});
