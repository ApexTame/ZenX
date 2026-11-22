import { color, defineModules } from '~/modules/moduleDefinition';
import {
  applyKickBackgroundColor,
  applyKickSubUiColor,
  DefaultKickBackgroundColor,
  DefaultKickSubUiColor,
} from '~/modules/appearance/kick-background-colors/changeKickBackgroundColors';

export default defineModules(['Appearance', 'Colors'], {
  'kick-background-color': color({
    label: 'Change Kick Background Colors',
    description: "Changes Kick's page background.",
    defaultValue: DefaultKickBackgroundColor,
    effect: (value) => applyKickBackgroundColor(document, value),
  }),
  'kick-sub-ui-color': color({
    label: 'Kick Sub UI Color',
    description: "Changes Kick's panels, menus, popouts, and dashboard cards.",
    defaultValue: DefaultKickSubUiColor,
    effect: (value) => applyKickSubUiColor(document, value),
  }),
});
