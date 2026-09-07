import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { moveChatToLeft } from '~/modules/chat-left-side/chatLeftSide';

export const ModuleId = 'chat-left-side';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Experience'],
  label: 'Chat on Left',
  description: 'Moves chat to the left side of the page.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? moveChatToLeft(document) : undefined),
});
