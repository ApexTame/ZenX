import { asRecord } from '~/common/objects';

export interface AdaptiveSpeedPlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getDuration: () => number;
  getBufferDuration: () => number;
  getLiveLatency: () => number;
  getPlaybackRate: () => number;
  setPlaybackRate: (rate: number) => void;
}

export interface AdaptiveSpeedSample {
  bufferSeconds: number;
  liveLatencySeconds: number | null;
  position: number;
}

export function isAdaptiveSpeedPlayer(value: unknown): value is AdaptiveSpeedPlayer {
  const player = asRecord(value);
  return (
    player !== null &&
    [
      'getHTMLVideoElement',
      'getDuration',
      'getBufferDuration',
      'getLiveLatency',
      'getPlaybackRate',
      'setPlaybackRate',
    ].every((method) => typeof player[method] === 'function')
  );
}

function readBufferedSeconds(video: HTMLVideoElement): number | null {
  const { buffered, currentTime } = video;
  if (!buffered.length) return null;
  for (let index = 0; index < buffered.length; index += 1) {
    const start = buffered.start(index);
    const end = buffered.end(index);
    if (start <= currentTime && currentTime <= end) return Math.max(0, end - currentTime);
  }
  return 0;
}

export function readAdaptiveSpeedSample(
  video: HTMLVideoElement,
  player: AdaptiveSpeedPlayer,
): AdaptiveSpeedSample | null {
  try {
    const nativeBuffer = player.getBufferDuration();
    const buffered = readBufferedSeconds(video);
    const latency = player.getLiveLatency();
    return {
      bufferSeconds:
        Number.isFinite(nativeBuffer) && nativeBuffer >= 0
          ? Math.min(nativeBuffer, buffered ?? nativeBuffer)
          : (buffered ?? 0),
      liveLatencySeconds: Number.isFinite(latency) && latency >= 0 ? latency : null,
      position: video.currentTime,
    };
  } catch {
    // A native player can be released before React removes its host.
    return null;
  }
}
