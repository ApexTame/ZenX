import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { HighlightUsersEditor } from '~/modules/highlight-users/components/HighlightUsersEditor';
import { hasHighlightUsersSettings, subscribeHighlightUsersSettings } from '~/modules/highlight-users/highlightUsers';

export const ModuleId = 'highlight-users';

export const Module = DefineModule('EDITOR', {
  category: [Categorys.Chat, 'Highlights'],
  label: 'Highlight Users',
  description: 'Highlights selected users with custom colors.',
  placement: 'start',
  editor: HighlightUsersEditor,
  hasData: hasHighlightUsersSettings,
  subscribe: subscribeHighlightUsersSettings,
});
