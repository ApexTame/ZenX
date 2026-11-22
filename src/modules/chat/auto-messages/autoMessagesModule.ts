import { defineModule, editor } from '~/modules/moduleDefinition';
import { AutoMessagesSettingId } from '~/modules/chat/auto-messages/autoMessageRules';
import { readAutoMessageRules, subscribeAutoMessageRules } from '~/modules/chat/auto-messages/autoMessageStore';
import { startAutoMessages } from '~/modules/chat/auto-messages/autoMessagesRuntime';
import { AutoMessagesEditor } from '~/modules/chat/auto-messages/components/AutoMessagesEditor';

export default defineModule(AutoMessagesSettingId, ['Chat', 'General'], {
  label: 'Auto Messages',
  description: 'Send messages on timers, commands, or events.',
  start: startAutoMessages,
  children: {
    'auto-messages-editor': editor({
      label: 'Saved Messages',
      description: 'Choose what to send and when.',
      placement: 'inline',
      buttonLabel: 'Manage',
      editor: AutoMessagesEditor,
      hasData: async () => readAutoMessageRules().length > 0,
      subscribe: subscribeAutoMessageRules,
    }),
  },
});
