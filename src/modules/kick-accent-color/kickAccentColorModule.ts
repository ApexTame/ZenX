import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { applyKickAccentColor } from '~/modules/kick-accent-color/kickAccentColor';
import { mountKickAccentLogo } from '~/modules/kick-accent-color/mountKickAccentLogo';

export const ModuleId = 'kick-accent-color';

export const Module = DefineModule('COLOR', {
  category: [Categorys.General, 'Appearance'],
  label: 'Kick Accent Color',
  description: "Replace Kick's green accent with your preferred color.",
  defaultValue: '#53FC18',
  effect: (color): (() => void) => {
    const removeAccent = applyKickAccentColor(document, color);
    const unmountLogo = mountKickAccentLogo(document);

    return (): void => {
      unmountLogo();
      removeAccent();
    };
  },
});
