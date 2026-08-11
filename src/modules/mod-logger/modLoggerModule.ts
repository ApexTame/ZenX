import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { setChatFeature } from '~/store/chatFeatures';

export const ModuleId = 'mod-logger';

export const Module = DefineModule('TOGGLE', {
  path: [Categorys.Chat, 'Moderation'],
  label: 'Mod Logger',
  hint: 'Show deleted messages, timeouts, and bans from the current chat session.',
  defaultValue: false,
  effect: (): (() => void) => {
    setChatFeature('moderationLogs', true);
    return (): void => setChatFeature('moderationLogs', false);
  },
});
