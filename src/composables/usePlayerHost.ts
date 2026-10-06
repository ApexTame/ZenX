import { findFiberParent, findReactComponent, getReactFiber, getReactRoot } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';

export function getPlayerFiber(element: HTMLElement): ReactFiber | null {
  return findFiberParent<Record<string, unknown>>(
    getReactFiber(element),
    (fiber) =>
      typeof fiber.type === 'string' &&
      (fiber.memoizedProps?.id === 'injected-channel-player' ||
        fiber.memoizedProps?.id === 'injected-embedded-channel-player-video'),
    60,
  );
}

export function getPlayerHost(video: HTMLVideoElement): HTMLElement | null {
  const host = getPlayerFiber(video)?.stateNode;
  return host instanceof HTMLElement ? host : null;
}

export function getPlayerVideo(element: HTMLElement): HTMLVideoElement | null {
  const root =
    getPlayerFiber(element) ??
    findFiberParent<Record<string, unknown>>(
      getReactFiber(element),
      (fiber) => {
        const props = fiber.memoizedProps;
        return Boolean(props && ('playbackVideoId' in props || ('identifier' in props && 'playback' in props)));
      },
      80,
    );
  if (!root) return null;
  const player = findReactComponent<{ videoPlayer?: { getHTMLVideoElement?: () => HTMLVideoElement } }>(
    (fiber) => typeof fiber.memoizedProps?.videoPlayer?.getHTMLVideoElement === 'function',
    root,
  )?.memoizedProps?.videoPlayer;
  const nativeVideo = player?.getHTMLVideoElement?.();
  if (nativeVideo instanceof HTMLVideoElement) return nativeVideo;
  const host = root.stateNode;
  if (host instanceof HTMLElement) {
    const portaledPlayer = findReactComponent<{ videoPlayer?: { getHTMLVideoElement?: () => HTMLVideoElement } }>(
      (fiber) => {
        const video = fiber.memoizedProps?.videoPlayer?.getHTMLVideoElement?.();
        return video instanceof HTMLVideoElement && host.contains(video);
      },
      getReactRoot(element.ownerDocument),
    )?.memoizedProps?.videoPlayer;
    const video = portaledPlayer?.getHTMLVideoElement?.();
    if (video instanceof HTMLVideoElement) return video;
  }
  const video = findReactComponent<Record<string, unknown>>(
    (fiber) => fiber.type === 'video' && fiber.memoizedProps?.id === 'video-player',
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
    const player = candidate.memoizedProps?.videoPlayer;
    return matches(player) && player?.getHTMLVideoElement?.() === video;
  }, getReactRoot(video.ownerDocument));
  const player = fiber?.memoizedProps?.videoPlayer;
  return matches(player) ? player : null;
}
