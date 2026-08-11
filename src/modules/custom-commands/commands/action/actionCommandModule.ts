import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { setChatFeature } from '~/store/chatFeatures';

export const ModuleId = 'action-command';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Moderation'],
  label: 'Action Command',
  description:
    'Enables a /action command that allows you to perform a actions in chat across multiple users this is dangerous if you dont know what you are doing',
  defaultValue: false,
  order: 40,
  effect: (): (() => void) => {
    setChatFeature('actionCommand', true);
    return (): void => setChatFeature('actionCommand', false);
  },
});
