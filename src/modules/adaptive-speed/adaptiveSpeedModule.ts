import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { adaptiveSpeed } from '~/modules/adaptive-speed/adaptiveSpeed';
import { mountAdaptiveSpeedButton } from '~/modules/adaptive-speed/mountAdaptiveSpeedButton';

export const ModuleId = 'adaptive-speed';

export const Module = DefineModule('TOGGLE', {
  path: [Categorys.Video, 'Video'],
  label: 'Adaptive Speed',
  hint: 'Add live playback speeds with automatic catch-up when the stream falls behind.',
  defaultValue: false,
  effect: (): (() => void) => {
    const stopController = adaptiveSpeed.start(document, window);
    const unmountButton = mountAdaptiveSpeedButton(document);

    return (): void => {
      unmountButton();
      stopController();
    };
  },
});
