import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { setChatFeature } from '~/store/chatFeatures';

export const ModuleId = 'action-command';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Moderation'],
  label: 'Action Command',
  description: 'Moderates every user whose message matches a pattern using /action. Use carefully.',
  defaultValue: false,
  effect: (enabled): void => setChatFeature('actionCommand', enabled),
});
