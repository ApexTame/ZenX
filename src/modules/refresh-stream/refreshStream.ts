import { asRecord } from '~/common/objects';
import { watchReactComponents } from '~/composables/UseReactHook';
import { getNativePlayer, getPlayerVideo } from '~/composables/usePlayerHost';
import type { AdaptiveSpeedPlayer } from '~/modules/adaptive-speed/adaptiveSpeedPlayer';
import { catchUpToLive } from '~/modules/refresh-stream/live-edge/catchUpToLive';
import { streamRefreshes, streamRefreshEvent } from '~/modules/refresh-stream/refreshStreamState';

interface StreamQuality {
  name: string;
}

interface RefreshablePlayer extends AdaptiveSpeedPlayer {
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
  addEventListener: (event: string, listener: () => void) => void;
  removeEventListener: (event: string, listener: () => void) => void;
}

function isRefreshablePlayer(value: unknown): value is RefreshablePlayer {
  const player = asRecord(value);
  return (
    player !== null &&
    [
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
    ].every((method) => typeof player[method] === 'function')
  );
}

export async function refreshStream(host: HTMLElement, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  const video = host instanceof HTMLVideoElement ? host : getPlayerVideo(host);
  const pending = video && streamRefreshes.get(video);
  if (pending) return pending;
  const player = video && getNativePlayer(video, isRefreshablePlayer);
  if (!host.isConnected || !video?.isConnected || !player || player.getDuration() !== Infinity) {
    throw new Error('The live stream player is unavailable.');
  }
  const path = player.getPath();
  if (!path) throw new Error('The live stream source is unavailable.');
  const paused = player.isPaused();
  const autoQuality = player.isAutoQualityMode();
  const qualityName = player.getQuality()?.name;
  const pageWindow = host.ownerDocument.defaultView;
  if (!pageWindow) throw new Error('The player window is unavailable.');

  // Release ZenX's rate before refresh captures a rate to restore.
  video.dispatchEvent(new Event(streamRefreshEvent));
  let load = (): void => undefined;
  const request = new Promise<void>((resolve, reject) => {
    let settled = false;
    let timer = 0;
    let stopVideoWatch = (): void => undefined;
    const catchUp = new AbortController();
    const listeners = new Map<string, () => void>();
    const finish = (error?: unknown): void => {
      if (settled) return;
      settled = true;
      catchUp.abort();
      stopVideoWatch();
      pageWindow.clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      listeners.forEach((listener, event) => {
        try {
          player.removeEventListener(event, listener);
        } catch {
          return;
        }
      });
      if (error) reject(error);
      else resolve();
    };
    const abort = (): void => finish(signal.reason);
    const ready = (): void => {
      try {
        if (!video.isConnected || player.getHTMLVideoElement() !== video) {
          throw new Error('The stream player changed while refreshing.');
        }
        // Kick's Ready listener reapplies its saved quality before this listener runs.
        const quality = autoQuality ? undefined : player.getQualities().find((item) => item.name === qualityName);
        if (quality) player.setQuality(quality);
        else player.setAutoQualityMode(true);
        if (paused) {
          player.pause();
          finish();
        } else player.play();
      } catch (error) {
        finish(error);
      }
    };
    listeners.set('Ready', ready);
    video.addEventListener(
      'playing',
      () => {
        if (settled) return;
        pageWindow.clearTimeout(timer);
        void catchUpToLive(video, player, catchUp.signal).then(() => finish(), finish);
      },
      { once: true, signal: catchUp.signal },
    );
    listeners.set('PlayerError', () => finish(new Error('Kick could not refresh the stream.')));
    listeners.set('Ended', () => finish(new Error('The live stream has ended.')));
    signal.addEventListener('abort', abort, { once: true });

    try {
      listeners.forEach((listener, event) => player.addEventListener(event, listener));
      stopVideoWatch = watchReactComponents<Record<string, unknown>, HTMLVideoElement>({
        document: video.ownerDocument,
        identify: (fiber) =>
          fiber.type === 'video' && fiber.stateNode === video
            ? { key: video.ownerDocument.location.pathname, data: video }
            : null,
        hook: () => () => finish(new Error('The stream player changed while refreshing.')),
      });
      timer = pageWindow.setTimeout(() => finish(new Error('Refreshing the stream timed out.')), 15_000);
      load = (): void => {
        if (settled) return;
        try {
          // Reload through Kick's IVS player. HTMLVideoElement.load() tears down its blob source.
          player.setLiveLowLatencyEnabled(true);
          player.setInitialBufferDuration(0.8);
          player.load(path);
        } catch (error) {
          finish(error);
        }
      };
    } catch (error) {
      finish(error);
    }
  });
  streamRefreshes.set(video, request);
  try {
    load();
    await request;
  } finally {
    streamRefreshes.delete(video);
  }
}
