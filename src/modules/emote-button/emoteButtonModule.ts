import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountEmoteButton } from '~/modules/emote-button/emoteButton';

export const ModuleId = 'emote-button-placement';

export const Module = DefineModule('SELECT', {
  category: [Categorys.Chat, 'Emotes'],
  label: 'ZenX Emote Button',
  description: 'Choose where the ZenX emote button appears.',
  defaultValue: 'input',
  options: [
    { value: 'input', label: 'Replace Native', description: "Replaces Kick's emote button in the chat input." },
    { value: 'below', label: 'Under input', description: "Adds ZenX below the input and keeps Kick's emote button." },
  ],
  effect: (value) => mountEmoteButton(value === 'below' ? 'below' : 'input'),
});
