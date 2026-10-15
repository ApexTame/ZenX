import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/modules/moduleDefinition';
import { loadModuleSettings, readModuleSetting } from '~/db/moduleSettings';
import { getKickPlayerWorkerController } from '~/lib/Kick/playerWorker';
import { startAutoMaxQuality } from '~/modules/auto-max-quality/autoMaxQuality';
import { allowNativeMaxQuality } from '~/modules/auto-max-quality/nativeQualityAccess';

export const ModuleId = 'auto-max-quality';

const controller = typeof window === 'undefined' ? null : getKickPlayerWorkerController(window);

if (controller) {
  void loadModuleSettings().then((): void => {
    controller.setAutoMaxQuality(readModuleSetting(ModuleId) === true);
  });
}

export const Module = DefineModule('TOGGLE', {
  category: [Categorys.Video, 'Stream Quality'],
  label: 'Auto Max Quality',
  description: 'Automatically selects the highest available quality.',
  defaultValue: false,
  effect: (enabled): (() => void) | undefined => {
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
