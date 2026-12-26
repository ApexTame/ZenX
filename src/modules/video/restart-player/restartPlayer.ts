import { watchReactComponents } from '~/composables/UseReactHook';
import { getNativePlayer, getPlayerVideo, hasMethods } from '~/composables/usePlayerHost';
import { readModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import { createAdaptiveSpeedController } from '~/modules/video/adaptive-speed/adaptiveSpeedController';
import type { AdaptiveSpeedPlayer } from '~/modules/video/adaptive-speed/adaptiveSpeedPlayer';
import {
  adaptiveSpeedStrengthSettingId,
  normalizeAdaptiveSpeedStrength,
} from '~/modules/video/adaptive-speed/adaptiveSpeedSettings';

interface StreamQuality {
  name: string;
}

interface RestartablePlayer extends AdaptiveSpeedPlayer {
  getPath: () => string;
  load: (path: string) => void;
  play: () => void;
  pause: () => void;
  isPaused: () => boolean;
  isAutoQualityMode: () => boolean;
  getQuality: () => StreamQuality | undefined;
  getQualities: () => StreamQuality[];
  setQuality: (quality: StreamQuality) => void;
  setAutoQualityMode: (enabled: boolean) => void;
  setLiveLowLatencyEnabled: (enabled: boolean) => void;
  setInitialBufferDuration: (duration: number) => void;
}

const restartablePlayerMethods = [
  'getHTMLVideoElement',
  'getBufferDuration',
  'getPlaybackRate',
  'setPlaybackRate',
  'getLiveLatency',
  'getDuration',
  'getPosition',
  'getPath',
  'load',
  'play',
  'pause',
  'isPaused',
  'isAutoQualityMode',
  'getQuality',
  'getQualities',
  'setQuality',
  'setAutoQualityMode',
  'setLiveLowLatencyEnabled',
  'setInitialBufferDuration',
  'addEventListener',
  'removeEventListener',
] as const;

const RestartTimeoutMs = 15_000;
const CatchUpTimeoutMs = 12_000;
const InitialBufferSeconds = 0.8;

const activeRestarts = new WeakMap<HTMLVideoElement, Promise<void>>();
const restartListeners = new WeakMap<HTMLVideoElement, Set<() => void>>();
export const playerRestartEvent = 'zenx-stream-refresh';

export function isRestartingPlayer(video: HTMLVideoElement): boolean {
  return activeRestarts.has(video);
}

export function getActivePlayerRestart(video: HTMLVideoElement): Promise<void> | undefined {
  return activeRestarts.get(video);
}

export function subscribePlayerRestart(video: HTMLVideoElement, listener: () => void): () => void {
  const listeners = restartListeners.get(video) ?? new Set<() => void>();
  listeners.add(listener);
  restartListeners.set(video, listeners);
  return (): void => {
    listeners.delete(listener);
    if (!listeners.size) restartListeners.delete(video);
  };
}

function isRestartablePlayer(value: unknown): value is RestartablePlayer {
  return hasMethods<RestartablePlayer>(value, restartablePlayerMethods);
}

async function catchUpToLiveEdge(
  video: HTMLVideoElement,
  player: AdaptiveSpeedPlayer,
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  const pageWindow = video.ownerDocument.defaultView;
  if (!pageWindow) return;

  const scope = new AbortController();
  let strength = normalizeAdaptiveSpeedStrength(readModuleSetting(adaptiveSpeedStrengthSettingId));
  const stopStrength = subscribeModuleSetting(adaptiveSpeedStrengthSettingId, (value) => {
    strength = normalizeAdaptiveSpeedStrength(value);
  });
  let controller: ReturnType<typeof createAdaptiveSpeedController> | undefined;
  let timer = 0;

  try {
    await new Promise<void>((resolve, reject) => {
      const done = (): void => resolve();
      signal.addEventListener('abort', () => reject(signal.reason), { once: true, signal: scope.signal });
      video.addEventListener('ended', done, { signal: scope.signal, passive: true });
      video.addEventListener('error', done, { signal: scope.signal, passive: true });
      timer = pageWindow.setTimeout(done, CatchUpTimeoutMs);
      controller = createAdaptiveSpeedController(video, player, {
        strength: () => strength,
        canRun: () => !signal.aborted,
        onTarget: done,
      });
    });
  } finally {
    scope.abort();
    pageWindow.clearTimeout(timer);
    controller?.dispose();
    stopStrength();
  }
}

export async function restartPlayer(host: HTMLElement, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  const video = host instanceof HTMLVideoElement ? host : getPlayerVideo(host);
  const existing = video && activeRestarts.get(video);
  if (existing) return existing;

  const player = video && getNativePlayer(video, isRestartablePlayer);
  if (!host.isConnected || !video?.isConnected || !player || player.getDuration() !== Infinity) {
    throw new Error('The live stream player is unavailable.');
  }
  const sourcePath = player.getPath();
  if (!sourcePath) throw new Error('The live stream source is unavailable.');

  const pageWindow = host.ownerDocument.defaultView;
  if (!pageWindow) throw new Error('The player window is unavailable.');

  const wasPaused = player.isPaused();
  const wasAutoQuality = player.isAutoQualityMode();
  const previousQuality = player.getQuality()?.name;

  // Release ZenX playback-rate controllers before capturing state for reload.
  video.dispatchEvent(new Event(playerRestartEvent));

  const run = async (): Promise<void> => {
    const scope = new AbortController();
    const playerListeners: Array<[string, () => void]> = [];
    let timeoutId = 0;
    let stopVideoWatch: (() => void) | undefined;

    try {
      await new Promise<void>((resolve, reject) => {
        const settle = (error?: unknown): void => {
          if (scope.signal.aborted) return;
          scope.abort();
          if (error) reject(error);
          else resolve();
        };

        const bindPlayerEvent = (event: string, listener: () => void): void => {
          player.addEventListener(event, listener);
          playerListeners.push([event, listener]);
        };

        signal.addEventListener('abort', () => settle(signal.reason), { once: true, signal: scope.signal });

        bindPlayerEvent('Ready', () => {
          try {
            if (!video.isConnected || player.getHTMLVideoElement() !== video) {
              throw new Error('The stream player changed while restarting.');
            }
            const quality = wasAutoQuality
              ? undefined
              : player.getQualities().find((item) => item.name === previousQuality);
            if (quality) player.setQuality(quality);
            else player.setAutoQualityMode(true);

            if (wasPaused) {
              player.pause();
              settle();
            } else {
              player.play();
            }
          } catch (error) {
            settle(error);
          }
        });
        bindPlayerEvent('PlayerError', () => settle(new Error('Kick could not restart the player.')));
        bindPlayerEvent('Ended', () => settle(new Error('The live stream has ended.')));

        video.addEventListener(
          'playing',
          () => {
            if (scope.signal.aborted) return;
            pageWindow.clearTimeout(timeoutId);
            catchUpToLiveEdge(video, player, scope.signal).then(() => settle(), settle);
          },
          { once: true, signal: scope.signal },
        );

        stopVideoWatch = watchReactComponents<Record<string, unknown>, HTMLVideoElement>({
          document: video.ownerDocument,
          filter: 'host',
          hostTag: 'video',
          identify: (fiber) =>
            fiber.type === 'video' && fiber.stateNode === video
              ? { key: video.ownerDocument.location.pathname, data: video }
              : null,
          hook: () => () => settle(new Error('The stream player changed while restarting.')),
        });

        timeoutId = pageWindow.setTimeout(
          () => settle(new Error('Restarting the player timed out.')),
          RestartTimeoutMs,
        );

        try {
          // Reload through Kick's IVS player; HTMLVideoElement.load() tears down its blob source.
          player.setLiveLowLatencyEnabled(true);
          player.setInitialBufferDuration(InitialBufferSeconds);
          player.load(sourcePath);
        } catch (error) {
          settle(error);
        }
      });
    } finally {
      scope.abort();
      pageWindow.clearTimeout(timeoutId);
      stopVideoWatch?.();
      for (const [event, listener] of playerListeners) {
        try {
          player.removeEventListener(event, listener);
        } catch {
          continue;
        }
      }
    }
  };

  const request = run();
  activeRestarts.set(video, request);
  try {
    restartListeners.get(video)?.forEach((listener) => listener());
    await request;
  } finally {
    if (activeRestarts.get(video) === request) {
      activeRestarts.delete(video);
      restartListeners.get(video)?.forEach((listener) => listener());
    }
  }
}
