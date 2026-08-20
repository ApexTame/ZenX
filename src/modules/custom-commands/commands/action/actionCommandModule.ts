import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { setChatFeature } from '~/store/chatFeatures';

export const ModuleId = 'action-command';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Moderation'],
  label: 'Action Command',
  description: 'Use /action to moderate multiple matching users at once. This command can be dangerous.',
  defaultValue: false,
  effect: (enabled): void => setChatFeature('actionCommand', enabled),
});
