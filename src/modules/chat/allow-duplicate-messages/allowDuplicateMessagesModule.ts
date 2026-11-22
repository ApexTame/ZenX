import { defineModule } from '~/modules/moduleDefinition';
import { startAllowDuplicateMessages } from '~/modules/chat/allow-duplicate-messages/allowDuplicateMessages';

export default defineModule('allow-duplicate-messages', ['Chat', 'Input'], {
  label: 'Bypass Duplicate Message Check',
  description: 'Allows sending the same message more than once.',
  start: startAllowDuplicateMessages,
});
