import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { mountQuickSendMessage } from '~/modules/quick-send-message/quickSendMessage';

export const ModuleId = 'quick-send-message';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Chat'],
  label: 'Quick Send Message',
  description: 'Use Ctrl + Enter to send a message and keep it in the chat input',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? mountQuickSendMessage() : undefined),
});
