import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { HighlightUsersEditor } from '~/modules/highlight-users/HighlightUsersEditor';
import { hasHighlightUsersSettings, subscribeHighlightUsersSettings } from '~/modules/highlight-users/highlightUsers';

export const ModuleId = 'highlight-users';

export const Module = DefineModule('EDITOR', {
  category: [Categorys.Chat, 'User'],
  label: 'Highlight Users',
  description: 'Highlight selected users, replies, and mentions with your chosen color.',
  editor: HighlightUsersEditor,
  hasData: hasHighlightUsersSettings,
  subscribe: subscribeHighlightUsersSettings,
  order: 31,
});
