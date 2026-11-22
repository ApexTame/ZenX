import { defineModule, select } from '~/modules/moduleDefinition';
import { mountEmoteButton } from '~/modules/chat/emote-button/emoteButton';

export default defineModule(
  'emote-button-placement',
  ['Chat', 'Emotes'],
  select({
    label: 'ZenX Emote Button',
    description: 'Choose where the ZenX emote button appears.',
    defaultValue: 'input',
    options: [
      { value: 'input', label: 'Replace Native', description: "Replaces Kick's emote button in the chat input." },
      { value: 'below', label: 'Under input', description: "Adds ZenX below the input and keeps Kick's emote button." },
    ],
    effect: (value) => mountEmoteButton(value === 'below' ? 'below' : 'input'),
  }),
);
