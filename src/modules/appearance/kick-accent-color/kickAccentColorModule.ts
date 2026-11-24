import {
  applyKickAccentColor,
  DefaultKickAccentColor,
  normalizeKickAccentColor,
} from '~/modules/appearance/kick-accent-color/kickAccentColor';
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
      const normalized = normalizeKickAccentColor(value);
      const removeAccent = applyKickAccentColor(document, normalized);
      const unmountLogo = normalized === DefaultKickAccentColor ? undefined : mountKickAccentLogo(document);
      return (): void => {
        unmountLogo?.();
        removeAccent();
      };
    },
  }),
);
