import { applyKickAccentColor } from '~/modules/appearance/kick-accent-color/kickAccentColor';
import { mountKickAccentLogo } from '~/modules/appearance/kick-accent-color/mountKickAccentLogo';
import { color, defineModule } from '~/modules/moduleDefinition';

export default defineModule(
  'kick-accent-color',
  ['Appearance', 'Colors'],
  color({
    label: 'Kick Accent Color',
    description: "Changes Kick's green accent color.",
    defaultValue: '#53FC18',
    effect: (value) => {
      const removeAccent = applyKickAccentColor(document, value);
      const unmountLogo = mountKickAccentLogo(document);
      return (): void => {
        unmountLogo();
        removeAccent();
      };
    },
  }),
);
