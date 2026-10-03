import { CustomCommandMenu } from '~/modules/custom-commands/components/CustomCommandMenu';
import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { setChatFeature } from '~/store/chatFeatures';

export const ModuleId = 'action-command';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Moderation'],
  label: 'Action Command',
  description: 'Moderates every user whose message matches a pattern using /action. Use carefully.',
  defaultValue: false,
  effect: (enabled): void => setChatFeature('actionCommand', enabled),
});

export const Chat = CustomCommandMenu;
