import { findFiberParent, getReactHost, watchReactComponents } from '~/composables/UseReactHook';

export interface CompressorNativePlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getVolume: () => number;
  setVolume: (volume: number) => void;
  setMuted: (muted: boolean) => void;
}

const forcedVideos = new WeakSet<HTMLVideoElement>();

export function isCompressorVolumeForced(video: HTMLVideoElement): boolean {
  return forcedVideos.has(video);
}

export function forceCompressorVolume(player: CompressorNativePlayer, host: HTMLElement): () => void {
  const video = player.getHTMLVideoElement();
  const volume = player.getVolume();
  const setVolume = player.setVolume;
  const hadOwnMethod = Object.hasOwn(player, 'setVolume');
  const lockedSetVolume = (): void => {};
  forcedVideos.add(video);
  setVolume.call(player, 1);
  player.setVolume = lockedSetVolume;
  const stopControls = watchReactComponents<
    { volume: number; isVolumeSliding: boolean; setVolume: unknown },
    HTMLElement
  >({
    document: video.ownerDocument,
    identify: (fiber) => {
      const props = fiber.memoizedProps;
      if (
        typeof props?.volume !== 'number' ||
        typeof props.isVolumeSliding !== 'boolean' ||
        typeof props.setVolume !== 'function' ||
        !findFiberParent(fiber, (parent) => parent.stateNode === host, 60)
      )
        return null;
      const element = getReactHost(fiber);
      return element ? { key: '', data: element } : null;
    },
    hook: (_fiber, element) => {
      const display = element.style.getPropertyValue('display');
      const priority = element.style.getPropertyPriority('display');
      element.style.setProperty('display', 'none', 'important');
      return (): void => {
        if (element.style.getPropertyValue('display') === 'none') {
          if (display) element.style.setProperty('display', display, priority);
          else element.style.removeProperty('display');
        }
      };
    },
  });
  return (): void => {
    stopControls();
    if (player.setVolume === lockedSetVolume) {
      if (hadOwnMethod) player.setVolume = setVolume;
      else Reflect.deleteProperty(player, 'setVolume');
      setVolume.call(player, volume);
    }
    forcedVideos.delete(video);
  };
}
