import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountQuickCopy } from '~/modules/quick-copy/quickCopy';

export const ModuleId = 'quick-copy';

export const Module = DefineModule('SELECT', {
  category: [Categorys.Chat, 'Input'],
  label: 'Quick Copy',
  description: 'Click chat text or emotes to add them to the input.',
  options: [
    { label: 'Disable', value: 'disabled' },
    { label: 'Emote only', value: 'emote-only' },
    { label: 'Emote + text', value: 'emote-text' },
    { label: 'Text only', value: 'text-only' },
  ],
  defaultValue: 'disabled',
  effect: mountQuickCopy,
});
