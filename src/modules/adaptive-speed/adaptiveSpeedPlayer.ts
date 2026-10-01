import { asRecord } from '~/common/objects';
import { getNativePlayer } from '~/composables/usePlayerHost';

interface AdaptiveSpeedPlayer {
  getBufferDuration: () => number;
  getLiveLatency: () => number;
}

export interface AdaptiveSpeedSample {
  bufferSeconds: number;
  liveLatencySeconds: number | null;
}

export interface AdaptiveSpeedMedia {
  video: HTMLVideoElement;
  readSample: (now: number) => AdaptiveSpeedSample;
  release: () => void;
}

const playerLookupInterval = 5_000;

function isAdaptiveSpeedPlayer(value: unknown): value is AdaptiveSpeedPlayer {
  const player = asRecord(value);
  return typeof player?.getBufferDuration === 'function' && typeof player.getLiveLatency === 'function';
}

function readPlayerNumber(read: (() => number) | undefined): number | null {
  if (!read) return null;
  try {
    const value = read();
    return Number.isFinite(value) && value >= 0 ? value : null;
  } catch {
    return null;
  }
}

function readBufferedSeconds(video: HTMLVideoElement): number {
  if (!Number.isFinite(video.currentTime)) return 0;
  try {
    for (let index = 0; index < video.buffered.length; index += 1) {
      const start = video.buffered.start(index);
      const end = video.buffered.end(index);
      if (start <= video.currentTime && video.currentTime < end) return end - video.currentTime;
    }
  } catch {
    return 0;
  }
  return 0;
}

function readBufferSeconds(video: HTMLVideoElement, player: AdaptiveSpeedPlayer | null): number {
  return readPlayerNumber(player?.getBufferDuration.bind(player)) ?? readBufferedSeconds(video);
}

export function createAdaptiveSpeedMedia(video: HTMLVideoElement): AdaptiveSpeedMedia {
  let player = getNativePlayer(video, isAdaptiveSpeedPlayer);
  let nextPlayerLookupAt = performance.now() + playerLookupInterval;
  const preservesPitch = video.preservesPitch;
  video.preservesPitch = true;

  return {
    video,
    readSample: (now): AdaptiveSpeedSample => {
      if (now >= nextPlayerLookupAt) {
        player = getNativePlayer(video, isAdaptiveSpeedPlayer);
        nextPlayerLookupAt = now + playerLookupInterval;
      }

      return {
        bufferSeconds: readBufferSeconds(video, player),
        liveLatencySeconds: readPlayerNumber(player?.getLiveLatency.bind(player)),
      };
    },
    release: (): void => {
      video.preservesPitch = preservesPitch;
    },
  };
}
