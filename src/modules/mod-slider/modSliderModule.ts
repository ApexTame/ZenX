import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { setChatFeature } from '~/store/chatFeatures';

export const ModuleId = 'moderation-slider';

export const Module = DefineModule('TOGGLE', {
  path: [Categorys.Chat, 'Moderation'],
  label: 'Moderation Slider',
  hint: 'Drag a chat message to quickly delete, timeout, or ban a user.',
  defaultValue: false,
  effect: (): (() => void) => {
    setChatFeature('moderationSlider', true);
    return (): void => setChatFeature('moderationSlider', false);
  },
});
