import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { adaptiveSpeed } from '~/modules/adaptive-speed/adaptiveSpeed';
import { mountAdaptiveSpeedButton } from '~/modules/adaptive-speed/mountAdaptiveSpeedButton';

export const Modules = {
  'adaptive-speed': DefineModule('TOGGLE', {
    category: [Categorys.Video, 'Player'],
    label: 'Adaptive Speed',
    description: 'Automatically speeds up live streams when they fall behind.',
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
};
