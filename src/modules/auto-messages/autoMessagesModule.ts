import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { AutoMessagesSettingId } from '~/modules/auto-messages/autoMessageRules';
import { readAutoMessageRules, subscribeAutoMessageRules } from '~/modules/auto-messages/autoMessageStore';
import { startAutoMessages } from '~/modules/auto-messages/autoMessagesRuntime';
import { AutoMessagesEditor } from '~/modules/auto-messages/components/AutoMessagesEditor';

const category: [number, string] = [Categorys.Chat, 'Experience'];

export const Modules = {
  [AutoMessagesSettingId]: DefineModule('TOGGLE', {
    category,
    label: 'Auto Messages',
    description: 'Send messages on timers, commands, or events.',
    defaultValue: false,
    effect: (enabled) => (enabled ? startAutoMessages() : undefined),
  }),
  'auto-messages-editor': DefineModule('EDITOR', {
    category,
    label: 'Saved Messages',
    description: 'Choose what to send and when.',
    placement: 'inline',
    buttonLabel: 'Manage',
    disabledIf: { setting: AutoMessagesSettingId, equals: false },
    editor: AutoMessagesEditor,
    hasData: async () => readAutoMessageRules().length > 0,
    subscribe: subscribeAutoMessageRules,
  }),
};
