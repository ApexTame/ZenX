import { HighlightMessagesEditor } from '~/modules/chat/highlight-messages/components/HighlightMessagesEditor';
import {
  hasHighlightMessageSettings,
  subscribeHighlightMessageSettings,
} from '~/modules/chat/highlight-messages/highlightMessages';
import { defineModules, editor, select } from '~/modules/moduleDefinition';
import { setRootAppearanceVariable } from '~/store/rootAppearance';

export default defineModules(['Chat', 'Highlights'], {
  'highlight-messages': editor({
    label: 'Highlight Messages',
    description: 'Highlights messages from selected Kick roles.',
    editor: HighlightMessagesEditor,
    hasData: hasHighlightMessageSettings,
    subscribe: subscribeHighlightMessageSettings,
  }),
  'highlight-style': select({
    label: 'Highlight Style',
    description: 'Adds borders to highlighted messages and matched phrases.',
    defaultValue: 'none',
    options: [
      { label: 'No Border', value: 'none', description: 'Keep highlights without borders.' },
      { label: 'Left Border', value: 'left', description: 'Add a border on the left.' },
      { label: 'Right Border', value: 'right', description: 'Add a border on the right.' },
      { label: 'Left and Right Border', value: 'both', description: 'Add borders on both sides.' },
    ],
    effect: (style) => {
      setRootAppearanceVariable('--zenx-highlight-border-left', style === 'left' || style === 'both' ? '3px' : '0px');
      setRootAppearanceVariable('--zenx-highlight-border-right', style === 'right' || style === 'both' ? '3px' : '0px');
    },
  }),
});
