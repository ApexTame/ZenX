import { KicksAppearanceEditor } from '~/modules/chat/kicks-appearance/components/KicksAppearanceEditor';
import {
  hasKicksAppearanceSettings,
  subscribeKicksAppearanceSettings,
} from '~/modules/chat/kicks-appearance/kicksAppearance';
import { defineModule, editor } from '~/modules/moduleDefinition';

export default defineModule(
  'kicks-appearance',
  ['Appearance', 'Cosmetics'],
  editor({
    label: 'KICKs Gift Appearance',
    description: 'Customize how KICKs gifts appear in chat.',
    editor: KicksAppearanceEditor,
    hasData: hasKicksAppearanceSettings,
    subscribe: subscribeKicksAppearanceSettings,
  }),
);
