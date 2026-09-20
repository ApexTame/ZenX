import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountQuickCopy } from '~/modules/quick-copy/quickCopy';

export const ModuleId = 'quick-copy';

export const Module = DefineModule('SELECT', {
  category: [Categorys.Chat, 'Input'],
  label: 'Quick Copy',
  description: 'Click chat text or emotes to add them to the input.',
  options: [
    { label: 'Disable', value: 'disabled', description: 'Disable quick copying.' },
    { label: 'Emote only', value: 'emote-only', description: 'Click on emotes to copy them to the chat input.' },
    {
      label: 'Emote + text',
      value: 'emote-text',
      description: 'Click on emotes or chat messages to copy them to the chat input.',
    },
    { label: 'Text only', value: 'text-only', description: 'Click on chat messages to copy them to the chat input.' },
  ],
  defaultValue: 'disabled',
  effect: mountQuickCopy,
});
