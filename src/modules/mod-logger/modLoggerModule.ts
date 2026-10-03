import { ModLogger } from '~/modules/mod-logger/components/ModLogger';
import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { setChatFeature } from '~/store/chatFeatures';

export const ModuleId = 'mod-logger';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Moderation'],
  label: 'Moderation Logger',
  description: 'Shows recent moderation actions in a panel.',
  defaultValue: false,
  effect: (enabled): void => setChatFeature('moderationLogs', enabled),
});

export const Chat = ModLogger;
