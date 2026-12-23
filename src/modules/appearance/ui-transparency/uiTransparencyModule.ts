import { defineModule } from '~/modules/moduleDefinition';
import { toggleRootAppearance } from '~/store/rootAppearance';

export const UiTransparencyClassName = 'zenx-ui-transparency';

export default defineModule('ui-transparency', ['Appearance', 'Colors'], {
  label: 'UI Transparency',
  description: 'Use transparent backgrounds for ZenX UI elements. This may affect performance.',
  effect: (enabled) => toggleRootAppearance(UiTransparencyClassName, enabled),
});
