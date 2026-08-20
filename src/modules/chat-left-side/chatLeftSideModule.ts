import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { moveChatToLeft } from '~/modules/chat-left-side/chatLeftSide';

export const ModuleId = 'chat-left-side';

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Chat'],
  label: 'Chat on Left',
  description: 'Move chat to the left and the channel sidebar to the right.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => (enabled ? moveChatToLeft(document) : undefined),
});
