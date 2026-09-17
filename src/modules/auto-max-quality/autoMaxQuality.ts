import { getKickPlayerWorkerController } from '~/lib/Kick/playerWorker';

interface QualityController {
  setEnabled: (enabled: boolean) => void;
}

export function interceptAutoMaxQualityWorkers(windowTarget: Window): QualityController {
  const controller = getKickPlayerWorkerController(windowTarget);
  return {
    setEnabled(enabled): void {
      controller.setAutoMaxQuality(enabled);
    },
  };
}
