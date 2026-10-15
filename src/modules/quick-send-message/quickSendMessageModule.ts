import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountQuickSendMessage } from '~/modules/quick-send-message/quickSendMessage';

export const ModuleId = 'quick-send-message';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Input'],
  label: 'Quick Send Message',
  description: 'Send with Ctrl + Enter and keep your message typed.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? mountQuickSendMessage() : undefined),
});
