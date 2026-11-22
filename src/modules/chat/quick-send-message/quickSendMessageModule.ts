import { defineModule } from '~/modules/moduleDefinition';
import { mountQuickSendMessage } from '~/modules/chat/quick-send-message/quickSendMessage';

export default defineModule('quick-send-message', ['Chat', 'Input'], {
  label: 'Quick Send Message',
  description: 'Send with Ctrl + Enter and keep your message typed.',
  start: mountQuickSendMessage,
});
