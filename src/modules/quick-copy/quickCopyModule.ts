import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { mountQuickCopy } from '~/modules/quick-copy/quickCopy';

export const ModuleId = 'quick-copy';

export const Module = DefineModule('SELECT', {
  category: [Categorys.Chat, 'Chat'],
  label: 'Quick Copy',
  description: 'quickly insert emotes and text into the chat input with a single click',
  options: [
    { label: 'Disable', value: 'disabled' },
    { label: 'Emote only', value: 'emote-only' },
    { label: 'Emote + text', value: 'emote-text' },
    { label: 'Text only', value: 'text-only' },
  ],
  defaultValue: 'disabled',
  effect: mountQuickCopy,
});
