import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { startSentMessageHistory } from '~/modules/sent-message-history/sentMessageHistory';

export const ModuleId = 'sent-message-history';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Input'],
  label: 'Sent Message History',
  description: 'Use Up and Down arrow keys in the chat input to revisit sent messages.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? startSentMessageHistory() : undefined),
});
