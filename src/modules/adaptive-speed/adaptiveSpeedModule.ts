import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { adaptiveSpeed } from '~/modules/adaptive-speed/adaptiveSpeed';
import { mountAdaptiveSpeedButton } from '~/modules/adaptive-speed/mountAdaptiveSpeedButton';

export const Modules = {
  'adaptive-speed': DefineModule('TOGGLE', {
    category: [Categorys.Video, 'Player'],
    label: 'Adaptive Speed',
    description: 'Catches up to live while protecting the stream buffer.',
    defaultValue: false,
    effect: (enabled): (() => void) | undefined => {
      if (!enabled) return undefined;

      const stopController = adaptiveSpeed.start(document, window);
      const unmountButton = mountAdaptiveSpeedButton(document);

      return (): void => {
        unmountButton();
        stopController();
      };
    },
  }),
  'adaptive-speed-strength': DefineModule('SLIDER', {
    category: [Categorys.Video, 'Player'],
    label: 'Catch-up Strength',
    description: 'Controls how quickly Adaptive Speed closes live delay.',
    defaultValue: 1,
    disabledIf: { setting: 'adaptive-speed', equals: false },
    options: { min: 1, max: 2, step: 0.25, unit: '×' },
    effect: (strength): void => adaptiveSpeed.setStrength(strength),
  }),
};
