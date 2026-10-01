import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { setChatFeature } from '~/store/chatFeatures';
import { ChatSearch } from '~/modules/chat-search/ChatSearch';

export const ModuleId = 'chat-search';
export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Chat, 'Experience'],
  label: 'Chat Search',
  description: 'Search chat messages and VOD chats to find past moments.',
  defaultValue: false,
  effect: (enabled): void => setChatFeature('chatSearch', enabled),
});
export const Chat = ChatSearch;
