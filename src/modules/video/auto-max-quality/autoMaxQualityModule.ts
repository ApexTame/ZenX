import { loadModuleSettings, readModuleSetting } from '~/db/moduleSettings';
import { getKickPlayerWorkerController } from '~/lib/Kick/playerWorker';
import { defineModule } from '~/modules/moduleDefinition';
import { startAutoMaxQuality } from '~/modules/video/auto-max-quality/autoMaxQuality';
import { allowNativeMaxQuality } from '~/modules/video/auto-max-quality/nativeQualityAccess';

const ModuleId = 'auto-max-quality';
const controller = typeof window === 'undefined' ? null : getKickPlayerWorkerController(window);

if (controller) {
  void loadModuleSettings().then((): void => {
    controller.setAutoMaxQuality(readModuleSetting(ModuleId) === true);
  });
}

export default defineModule(ModuleId, ['Video', 'Stream Quality'], {
  label: 'Auto Max Quality',
  description: 'Automatically selects the highest available quality.',
  effect: (enabled) => {
    controller?.setAutoMaxQuality(enabled);
    if (!enabled) return;
    const restoreQualityAccess = allowNativeMaxQuality(document);
    const stopPlayers = startAutoMaxQuality();
    return (): void => {
      stopPlayers();
      restoreQualityAccess();
      controller?.setAutoMaxQuality(false);
    };
  },
});
