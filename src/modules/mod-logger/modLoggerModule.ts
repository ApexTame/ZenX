import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { setChatFeature } from '~/store/chatFeatures';

export const ModuleId = 'mod-logger';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Moderation'],
  label: 'Moderation Logger',
  description: 'Show deleted, timeouts, bans from the current chat session in a panel.',
  defaultValue: false,
  effect: (): (() => void) => {
    setChatFeature('moderationLogs', true);
    return (): void => setChatFeature('moderationLogs', false);
  },
});
