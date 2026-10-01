import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { BlockedContentEditor } from '~/modules/blocked-content/BlockedContentEditor';
import { hasBlockedContentSettings, subscribeBlockedContentSettings } from '~/modules/blocked-content/blockedContent';

export const ModuleId = 'blocked-content';
export const Module = DefineModule('EDITOR', {
  category: [Categorys.Chat, 'Experience'],
  label: 'Blocked Users, Emotes & Phrases',
  description: 'Hide messages from selected users or containing Kick or 7TV emotes or phrases, only in your chat.',
  editor: BlockedContentEditor,
  hasData: hasBlockedContentSettings,
  subscribe: subscribeBlockedContentSettings,
});
