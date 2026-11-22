import { defineModule } from '~/modules/moduleDefinition';
import { setChatFeature } from '~/store/chatFeatures';
import { ChatSearch } from '~/modules/chat/chat-search/ChatSearch';

export default defineModule('chat-search', ['Chat', 'General'], {
  label: 'Chat Search',
  description: 'Search chat messages and VOD chats to find past moments.',
  effect: (enabled) => setChatFeature('chatSearch', enabled),
  chat: ChatSearch,
});
