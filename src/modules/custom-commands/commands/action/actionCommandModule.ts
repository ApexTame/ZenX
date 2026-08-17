import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { setChatFeature } from '~/store/chatFeatures';

export const ModuleId = 'action-command';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Moderation'],
  label: 'Action Command',
  description: 'Allows you to use a /action command to perform a actions in chat to mutitple users at once',
  defaultValue: false,
  effect: (): (() => void) => {
    setChatFeature('actionCommand', true);
    return (): void => setChatFeature('actionCommand', false);
  },
});
