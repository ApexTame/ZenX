import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { KicksAppearanceEditor } from '~/modules/kicks-appearance/components/KicksAppearanceEditor';
import {
  hasKicksAppearanceSettings,
  subscribeKicksAppearanceSettings,
} from '~/modules/kicks-appearance/kicksAppearance';

export const ModuleId = 'kicks-appearance';

export const Module = DefineModule('EDITOR', {
  category: [Categorys.Chat, 'KICKs'],
  label: 'KICKs Gift Appearance',
  description: 'Customize how KICKs gifts appear in chat.',
  placement: 'start',
  editor: KicksAppearanceEditor,
  hasData: hasKicksAppearanceSettings,
  subscribe: subscribeKicksAppearanceSettings,
});
