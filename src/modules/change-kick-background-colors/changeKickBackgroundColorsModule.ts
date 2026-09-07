import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import {
  applyKickBackgroundColor,
  applyKickSubUiColor,
  DefaultKickBackgroundColor,
  DefaultKickSubUiColor,
} from '~/modules/change-kick-background-colors/changeKickBackgroundColors';

export const Modules = {
  'kick-background-color': DefineModule('COLOR', {
    category: [Categorys.Appearance, 'Colors'],
    label: 'Change Kick Background Colors',
    description: "Changes Kick's website background without changing menus or popouts.",
    defaultValue: DefaultKickBackgroundColor,
    effect: (color): (() => void) => applyKickBackgroundColor(document, color),
  }),
  'kick-sub-ui-color': DefineModule('COLOR', {
    category: [Categorys.Appearance, 'Colors'],
    label: 'Kick Sub UI Color',
    description: "Changes Kick's panels, menus, popouts, and dashboard cards.",
    defaultValue: DefaultKickSubUiColor,
    effect: (color): (() => void) => applyKickSubUiColor(document, color),
  }),
};
