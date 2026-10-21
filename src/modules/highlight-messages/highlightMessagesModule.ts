import { Categorys } from '~/app/settings/settings';
import { HighlightMessagesEditor } from '~/modules/highlight-messages/components/HighlightMessagesEditor';
import {
  hasHighlightMessageSettings,
  subscribeHighlightMessageSettings,
} from '~/modules/highlight-messages/highlightMessages';
import { DefineModule } from '~/modules/moduleDefinition';
import { setRootAppearanceVariable } from '~/store/rootAppearance';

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

export const Modules = {
  'highlight-style': DefineModule('SELECT', {
    category: [Categorys.Chat, 'Highlights'],
    label: 'Highlight Style',
    description: 'Adds borders to highlighted messages and matched phrases.',
    defaultValue: 'none',
    options: [
      { label: 'No Border', value: 'none', description: 'Keep highlights without borders.' },
      { label: 'Left Border', value: 'left', description: 'Add a border on the left.' },
      { label: 'Right Border', value: 'right', description: 'Add a border on the right.' },
      { label: 'Left and Right Border', value: 'both', description: 'Add borders on both sides.' },
    ],
    effect: (style): void => {
      setRootAppearanceVariable('--zenx-highlight-border-left', style === 'left' || style === 'both' ? '3px' : '0px');
      setRootAppearanceVariable('--zenx-highlight-border-right', style === 'right' || style === 'both' ? '3px' : '0px');
    },
  }),
};
