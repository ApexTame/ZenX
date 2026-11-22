import { defineModule, editor } from '~/modules/moduleDefinition';
import { BlockedContentEditor } from '~/modules/chat/blocked-content/components/BlockedContentEditor';
import {
  hasBlockedContentSettings,
  subscribeBlockedContentSettings,
} from '~/modules/chat/blocked-content/blockedContent';

export default defineModule(
  'blocked-content',
  ['Chat', 'General'],
  editor({
    label: 'Blocked Content',
    description: 'Block messages from selected users, emotes, or phrases.',
    editor: BlockedContentEditor,
    hasData: hasBlockedContentSettings,
    subscribe: subscribeBlockedContentSettings,
  }),
);
