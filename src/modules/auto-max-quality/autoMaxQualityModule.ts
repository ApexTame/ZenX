import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { loadModuleSettings, readModuleSetting } from '~/db/database';
import { interceptAutoMaxQualityWorkers } from '~/modules/auto-max-quality/autoMaxQuality';

export const ModuleId = 'auto-max-quality';

const controller = typeof window === 'undefined' ? null : interceptAutoMaxQualityWorkers(window);

if (controller) {
  void loadModuleSettings().then((): void => {
    controller.setEnabled(readModuleSetting(ModuleId) === true);
  });
}

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'Video'],
  label: 'Auto Max Quality',
  description: 'Keep playback on the highest quality offered by the streamer.',
  defaultValue: false,
  effect: (): (() => void) => {
    controller?.setEnabled(true);
    return (): void => controller?.setEnabled(false);
  },
});
