import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountQuickSendMessage } from '~/modules/quick-send-message/quickSendMessage';

export const ModuleId = 'quick-send-message';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Input'],
  label: 'Quick Send Message',
  description: 'Sends with Ctrl + Enter while keeping the message in the input.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? mountQuickSendMessage() : undefined),
});
