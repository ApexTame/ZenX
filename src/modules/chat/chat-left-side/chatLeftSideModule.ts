import { defineModule } from '~/modules/moduleDefinition';
import { moveChatToLeft } from '~/modules/chat/chat-left-side/chatLeftSide';

export default defineModule('chat-left-side', ['Chat', 'General'], {
  label: 'Chat on Left',
  description: 'Moves chat to the left side of the page.',
  start: () => moveChatToLeft(document),
});
