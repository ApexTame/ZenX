import { readModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import { createAdaptiveSpeedController } from '~/modules/adaptive-speed/adaptiveSpeedController';
import type { AdaptiveSpeedPlayer } from '~/modules/adaptive-speed/adaptiveSpeedPlayer';
import {
  adaptiveSpeedStrengthSettingId,
  normalizeAdaptiveSpeedStrength,
} from '~/modules/adaptive-speed/adaptiveSpeedSettings';

const catchUpTimeout = 12_000;

export async function catchUpToLive(
  video: HTMLVideoElement,
  player: AdaptiveSpeedPlayer,
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  const pageWindow = video.ownerDocument.defaultView;
  if (!pageWindow) return;
  const listeners = new AbortController();
  let controller: ReturnType<typeof createAdaptiveSpeedController> | undefined;
  let timer = 0;
  let strength = normalizeAdaptiveSpeedStrength(readModuleSetting(adaptiveSpeedStrengthSettingId));
  const unsubscribe = subscribeModuleSetting(adaptiveSpeedStrengthSettingId, (value) => {
    strength = normalizeAdaptiveSpeedStrength(value);
  });

  try {
    await new Promise<void>((resolve, reject) => {
      const complete = (): void => resolve();
      const abort = (): void => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true, signal: listeners.signal });
      for (const event of ['ended', 'error']) {
        video.addEventListener(event, complete, { signal: listeners.signal, passive: true });
      }
      timer = pageWindow.setTimeout(complete, catchUpTimeout);
      controller = createAdaptiveSpeedController(video, player, {
        strength: () => strength,
        canRun: () => !signal.aborted,
        onTarget: complete,
      });
    });
  } finally {
    listeners.abort();
    pageWindow.clearTimeout(timer);
    controller?.dispose();
    unsubscribe();
  }
}
