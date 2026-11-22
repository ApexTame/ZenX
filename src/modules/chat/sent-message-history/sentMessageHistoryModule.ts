import { defineModule } from '~/modules/moduleDefinition';
import { startSentMessageHistory } from '~/modules/chat/sent-message-history/sentMessageHistory';

export default defineModule('sent-message-history', ['Chat', 'Input'], {
  label: 'Sent Message History',
  description: 'Use Up and Down in chat to revisit sent messages.',
  start: startSentMessageHistory,
});
