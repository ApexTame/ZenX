import { defineModule, select } from '~/modules/moduleDefinition';
import { mountQuickCopy } from '~/modules/chat/quick-copy/quickCopy';

export default defineModule(
  'quick-copy',
  ['Chat', 'Input'],
  select({
    label: 'Quick Copy',
    description: 'Click chat text or emotes to add them to the input.',
    defaultValue: 'disabled',
    options: [
      { label: 'Disable', value: 'disabled', description: 'Disable quick copying.' },
      { label: 'Emote only', value: 'emote-only', description: 'Click on emotes to copy them to the chat input.' },
      {
        label: 'Emote + text',
        value: 'emote-text',
        description: 'Click text or emotes to copy them to the chat input.',
      },
      { label: 'Text only', value: 'text-only', description: 'Click on chat messages to copy them to the chat input.' },
    ],
    effect: mountQuickCopy,
  }),
);
