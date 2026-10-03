import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { BlockedContentEditor } from '~/modules/blocked-content/components/BlockedContentEditor';
import { hasBlockedContentSettings, subscribeBlockedContentSettings } from '~/modules/blocked-content/blockedContent';

export const ModuleId = 'blocked-content';
export const Module = DefineModule('EDITOR', {
  category: [Categorys.Chat, 'Experience'],
  label: 'Blocked Content',
  description: 'Block messages from selected users, emotes, or phrases',
  editor: BlockedContentEditor,
  hasData: hasBlockedContentSettings,
  subscribe: subscribeBlockedContentSettings,
});
