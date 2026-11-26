import ShortcutInput from '~/app/settings/components/inputs/ShortcutInput';
import { ChatSearch, chatSearchShortcutSettingId } from '~/modules/chat/chat-search/ChatSearch';
import { defineModule, text } from '~/modules/moduleDefinition';

export default defineModule('chat-search', ['Chat', 'General'], {
  label: 'Stream Search',
  description: 'Search chat messages, VOD transcripts, channel users, and chat stats.',
  chat: ChatSearch,
  children: {
    [chatSearchShortcutSettingId]: text({
      label: 'Search Keybind',
      description: 'Set a keybind to toggle Stream Search.',
      defaultValue: '',
      input: ShortcutInput,
    }),
  },
});
