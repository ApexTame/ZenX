import { Categorys } from '~/app/settings/settings';
import { HighlightMessagesEditor } from '~/modules/highlight-messages/components/HighlightMessagesEditor';
import {
  hasHighlightMessageSettings,
  subscribeHighlightMessageSettings,
} from '~/modules/highlight-messages/highlightMessages';
import { DefineModule } from '~/modules/moduleDefinition';

export const ModuleId = 'highlight-messages';

export const Module = DefineModule('EDITOR', {
  category: [Categorys.Chat, 'Highlights'],
  label: 'Highlight Messages',
  description: 'Highlights messages from selected Kick roles.',
  placement: 'start',
  editor: HighlightMessagesEditor,
  hasData: hasHighlightMessageSettings,
  subscribe: subscribeHighlightMessageSettings,
});
