import { asRecord } from '~/common/objects';
import { getNativePlayer, getPlayerVideo } from '~/composables/usePlayerHost';

interface StreamQuality {
  name: string;
}

const refreshes = new WeakMap<HTMLVideoElement, Promise<void>>();

interface RefreshablePlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getDuration: () => number;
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
  addEventListener: (event: string, listener: () => void) => void;
  removeEventListener: (event: string, listener: () => void) => void;
}

function isRefreshablePlayer(value: unknown): value is RefreshablePlayer {
  const player = asRecord(value);
  return (
    player !== null &&
    [
      'getHTMLVideoElement',
      'getDuration',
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
      'addEventListener',
      'removeEventListener',
    ].every((method) => typeof player[method] === 'function')
  );
}

export async function refreshStream(host: HTMLElement, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  const video = host instanceof HTMLVideoElement ? host : getPlayerVideo(host);
  const pending = video && refreshes.get(video);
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

  const request = new Promise<void>((resolve, reject) => {
    let settled = false;
    let timer = 0;
    const listeners = new Map<string, () => void>();
    const finish = (error?: unknown): void => {
      if (settled) return;
      settled = true;
      pageWindow.clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      listeners.forEach((listener, event) => player.removeEventListener(event, listener));
      if (error) reject(error);
      else resolve();
    };
    const abort = (): void => finish(signal.reason);
    const ready = (): void => {
      try {
        if (!host.isConnected || !video.isConnected || player.getHTMLVideoElement() !== video) {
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
    listeners.set('Playing', () => finish());
    listeners.set('PlayerError', () => finish(new Error('Kick could not refresh the stream.')));
    listeners.set('Ended', () => finish(new Error('The live stream has ended.')));
    signal.addEventListener('abort', abort, { once: true });

    try {
      listeners.forEach((listener, event) => player.addEventListener(event, listener));
      timer = pageWindow.setTimeout(() => finish(new Error('Refreshing the stream timed out.')), 15_000);
      // Reload through Kick's IVS player. HTMLVideoElement.load() tears down its blob source.
      player.load(path);
    } catch (error) {
      finish(error);
    }
  });
  refreshes.set(video, request);
  try {
    await request;
  } finally {
    refreshes.delete(video);
  }
}
