import { asRecord } from '~/common/objects';
import {
  findFiberParent,
  findReactComponent,
  getCurrentReactFiber,
  getReactFiber,
  getReactRoot,
} from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';

export function createObjectId(): (value: object) => number {
  const identities = new WeakMap<object, number>();
  let sequence = 0;
  return (value: object): number => {
    let id = identities.get(value);
    if (id === undefined) {
      id = ++sequence;
      identities.set(value, id);
    }
    return id;
  };
}

export function hasMethods<Target>(value: unknown, methods: readonly (keyof Target & string)[]): value is Target {
  const record = asRecord(value);
  return record !== null && methods.every((method) => typeof record[method] === 'function');
}

function getNativeVideo(player?: { getHTMLVideoElement?: () => HTMLVideoElement }): HTMLVideoElement | null {
  try {
    const video = player?.getHTMLVideoElement?.();
    return video instanceof HTMLVideoElement && video.isConnected ? video : null;
  } catch {
    return null;
  }
}

function getCurrentElementFiber(element: HTMLElement): ReactFiber | null {
  const fiber = element.isConnected ? getReactFiber(element) : null;
  return fiber && getCurrentReactFiber(fiber);
}

export function getPlayerFiber(element: HTMLElement): ReactFiber | null {
  return findFiberParent<Record<string, unknown>>(
    getCurrentElementFiber(element),
    (fiber) =>
      typeof fiber.type === 'string' &&
      (fiber.memoizedProps?.id === 'injected-channel-player' ||
        fiber.memoizedProps?.id === 'injected-embedded-channel-player-video'),
    60,
  );
}

export function getPlayerHost(video: HTMLVideoElement): HTMLElement | null {
  const host = getPlayerFiber(video)?.stateNode;
  return host instanceof HTMLElement && host.isConnected ? host : null;
}

export function getPlayerVideo(element: HTMLElement): HTMLVideoElement | null {
  const root =
    getPlayerFiber(element) ??
    findFiberParent<Record<string, unknown>>(
      getCurrentElementFiber(element),
      (fiber) => {
        const props = fiber.memoizedProps;
        return Boolean(props && ('playbackVideoId' in props || ('identifier' in props && 'playback' in props)));
      },
      80,
    );
  if (!root) return null;
  let nativeVideo: HTMLVideoElement | null = null;
  findReactComponent<{ videoPlayer?: { getHTMLVideoElement?: () => HTMLVideoElement } }>((fiber) => {
    if (typeof fiber.type === 'string') return false;
    nativeVideo = getNativeVideo(fiber.memoizedProps?.videoPlayer);
    return nativeVideo !== null;
  }, root);
  if (nativeVideo) return nativeVideo;
  const host = root.stateNode;
  if (host instanceof HTMLElement) {
    const portaledPlayer = findReactComponent<{ videoPlayer?: { getHTMLVideoElement?: () => HTMLVideoElement } }>(
      (fiber) => {
        if (typeof fiber.type === 'string') return false;
        const video = getNativeVideo(fiber.memoizedProps?.videoPlayer);
        return video !== null && host.contains(video);
      },
      getReactRoot(element.ownerDocument),
    )?.memoizedProps?.videoPlayer;
    const video = getNativeVideo(portaledPlayer);
    if (video) return video;
  }
  const video = findReactComponent<Record<string, unknown>>(
    (fiber) =>
      fiber.type === 'video' &&
      fiber.memoizedProps?.id === 'video-player' &&
      fiber.stateNode instanceof HTMLVideoElement &&
      fiber.stateNode.isConnected,
    root,
  )?.stateNode;
  return video instanceof HTMLVideoElement ? video : null;
}

export function getNativePlayer<Player>(
  video: HTMLVideoElement,
  matches: (value: unknown) => value is Player,
): Player | null {
  // Kick's reverse portal gives the video a different React owner from its player API.
  const fiber = findReactComponent<{ videoPlayer?: { getHTMLVideoElement?: () => HTMLVideoElement } }>((candidate) => {
    if (typeof candidate.type === 'string') return false;
    const player = candidate.memoizedProps?.videoPlayer;
    return player != null && matches(player) && getNativeVideo(player) === video;
  }, getReactRoot(video.ownerDocument));
  const player = fiber?.memoizedProps?.videoPlayer;
  return matches(player) ? player : null;
}

interface SeekPlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  seekTo: (seconds: number) => void;
}

export function seekPlayerVideo(video: HTMLVideoElement, seconds: number, fallbackToVideo = true): boolean {
  if (!Number.isFinite(seconds) || !Number.isFinite(video.duration) || video.duration <= 0) return false;
  const target = Math.max(0, Math.min(seconds, video.duration));
  const player = getNativePlayer<SeekPlayer>(video, (value): value is SeekPlayer =>
    hasMethods<SeekPlayer>(value, ['getHTMLVideoElement', 'seekTo']),
  );
  if (player) {
    player.seekTo(target);
    return true;
  }
  if (!fallbackToVideo) return false;
  video.currentTime = target;
  return true;
}

export function getActivePlayerVideo(
  videos: Iterable<HTMLVideoElement>,
  pageDocument: Document = document,
): HTMLVideoElement | null {
  const connected: HTMLVideoElement[] = [];
  for (const video of videos) {
    if (video.isConnected) connected.push(video);
  }
  if (!connected.length) return null;

  const active = pageDocument.activeElement;
  if (active instanceof Node) {
    const focused = connected.find((video) => video === active || getPlayerHost(video)?.contains(active));
    if (focused) return focused;
  }

  let best: HTMLVideoElement | null = null;
  let bestArea = 0;
  for (const video of connected) {
    const { width, height } = video.getBoundingClientRect();
    const area = width * height;
    if (area > bestArea) {
      bestArea = area;
      best = video;
    }
  }
  return best ?? connected[0]!;
}
