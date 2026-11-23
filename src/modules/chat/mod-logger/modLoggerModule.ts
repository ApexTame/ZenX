import { ModLogger } from '~/modules/chat/mod-logger/components/ModLogger';
import { defineModule } from '~/modules/moduleDefinition';

export default defineModule('mod-logger', ['Chat', 'Moderation'], {
  label: 'Moderation Logger',
  description: 'Log deleted messages, timeouts and bans.',
  chat: ModLogger,
});
