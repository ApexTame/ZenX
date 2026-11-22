import { ModLogger } from '~/modules/chat/mod-logger/components/ModLogger';
import { defineModule } from '~/modules/moduleDefinition';
import { setChatFeature } from '~/store/chatFeatures';

export default defineModule('mod-logger', ['Chat', 'Moderation'], {
  label: 'Moderation Logger',
  description: 'Log deleted messages, timeouts and bans.',
  effect: (enabled) => setChatFeature('moderationLogs', enabled),
  chat: ModLogger,
});
