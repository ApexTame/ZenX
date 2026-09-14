import { asRecord } from '~/common/objects';

interface ReactFiber {
  child: ReactFiber | null;
  sibling: ReactFiber | null;
  memoizedProps: unknown;
}

interface AdaptiveSpeedPlayer {
  getBufferDuration: () => number;
  getLiveLatency: () => number;
}

export interface AdaptiveSpeedSample {
  bufferSeconds: number;
  droppedFrames: boolean;
  liveLatencySeconds: number | null;
}

export interface AdaptiveSpeedMedia {
  video: HTMLVideoElement;
  readSample: (now: number) => AdaptiveSpeedSample;
  release: () => void;
}

const playerLookupInterval = 5_000;

function getReactFiber(element: Element): ReactFiber | null {
  const fiberKey = Object.keys(element).find(
    (key) => key.startsWith('__reactFiber$') || key.startsWith('__reactInternalInstance$'),
  );
  return fiberKey ? (Reflect.get(element, fiberKey) as ReactFiber) : null;
}

function isAdaptiveSpeedPlayer(value: unknown): value is AdaptiveSpeedPlayer {
  const player = asRecord(value);
  return typeof player?.getBufferDuration === 'function' && typeof player.getLiveLatency === 'function';
}

function findAdaptiveSpeedPlayer(video: HTMLVideoElement): AdaptiveSpeedPlayer | null {
  const playerRoot = video.closest('#injected-channel-player') ?? video;
  const firstFiber = getReactFiber(playerRoot);
  if (!firstFiber) return null;

  const fibers: ReactFiber[] = [firstFiber];
  const visited = new Set<ReactFiber>();

  while (fibers.length) {
    const fiber = fibers.shift();
    if (!fiber || visited.has(fiber)) continue;
    visited.add(fiber);

    const player = asRecord(fiber.memoizedProps)?.videoPlayer;
    if (isAdaptiveSpeedPlayer(player)) return player;
    if (fiber.child) fibers.push(fiber.child);
    if (fiber.sibling) fibers.push(fiber.sibling);
  }

  return null;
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

function readSeekableLatency(video: HTMLVideoElement): number | null {
  if (!Number.isFinite(video.currentTime) || !video.seekable.length) return null;
  try {
    const liveEdge = video.seekable.end(video.seekable.length - 1);
    const latency = liveEdge - video.currentTime;
    return Number.isFinite(latency) && latency >= 0 ? latency : null;
  } catch {
    return null;
  }
}

function readBufferSeconds(video: HTMLVideoElement, player: AdaptiveSpeedPlayer | null): number {
  return readPlayerNumber(player?.getBufferDuration.bind(player)) ?? readBufferedSeconds(video);
}

function readLiveLatencySeconds(video: HTMLVideoElement, player: AdaptiveSpeedPlayer | null): number | null {
  return readPlayerNumber(player?.getLiveLatency.bind(player)) ?? readSeekableLatency(video);
}

function readDroppedFrames(video: HTMLVideoElement): number | null {
  try {
    return video.getVideoPlaybackQuality?.().droppedVideoFrames ?? null;
  } catch {
    return null;
  }
}

export function createAdaptiveSpeedMedia(video: HTMLVideoElement): AdaptiveSpeedMedia {
  let player = findAdaptiveSpeedPlayer(video);
  let nextPlayerLookupAt = Date.now() + playerLookupInterval;
  let lastDroppedFrames = readDroppedFrames(video);
  const preservesPitch = video.preservesPitch;
  video.preservesPitch = true;

  return {
    video,
    readSample: (now): AdaptiveSpeedSample => {
      if (!player && now >= nextPlayerLookupAt) {
        player = findAdaptiveSpeedPlayer(video);
        nextPlayerLookupAt = now + playerLookupInterval;
      }

      const droppedFrames = readDroppedFrames(video);
      const droppedFramesIncreased =
        droppedFrames !== null && lastDroppedFrames !== null && droppedFrames - lastDroppedFrames >= 2;
      lastDroppedFrames = droppedFrames;

      return {
        bufferSeconds: readBufferSeconds(video, player),
        droppedFrames: droppedFramesIncreased,
        liveLatencySeconds: readLiveLatencySeconds(video, player),
      };
    },
    release: (): void => {
      video.preservesPitch = preservesPitch;
    },
  };
}
