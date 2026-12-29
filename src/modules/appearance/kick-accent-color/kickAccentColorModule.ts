import { normalizeHexColor } from '~/common/color';
import { applyKickAccentColor, DefaultKickAccentColor } from '~/modules/appearance/kick-accent-color/kickAccentColor';
import { mountKickAccentLogo } from '~/modules/appearance/kick-accent-color/mountKickAccentLogo';
import { color, defineModule } from '~/modules/moduleDefinition';

export default defineModule(
  'kick-accent-color',
  ['Appearance', 'Colors'],
  color({
    label: 'Kick Accent Color',
    description: "Changes Kick's green accent color.",
    defaultValue: DefaultKickAccentColor,
    effect: (value) => {
      const normalized = normalizeHexColor(value) ?? DefaultKickAccentColor;
      const removeAccent = applyKickAccentColor(document, normalized);
      const unmountLogo = mountKickAccentLogo(document, normalized !== DefaultKickAccentColor);
      return (): void => {
        unmountLogo();
        removeAccent();
      };
    },
  }),
);
