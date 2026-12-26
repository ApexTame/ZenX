import { findFiberParent, getReactHost, watchReactComponents } from '~/composables/UseReactHook';

export interface CompressorNativePlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getVolume: () => number;
  setVolume: (volume: number) => void;
  setMuted: (muted: boolean) => void;
}

interface NativeVolumeControlProps {
  volume: number;
  isVolumeSliding: boolean;
  setVolume: unknown;
}

const forcedVideos = new WeakSet<HTMLVideoElement>();

export function isCompressorVolumeForced(video: HTMLVideoElement): boolean {
  return forcedVideos.has(video);
}

export function forceCompressorVolume(player: CompressorNativePlayer, host: HTMLElement): () => void {
  const video = player.getHTMLVideoElement();
  const savedVolume = player.getVolume();
  const originalSetVolume = player.setVolume;
  const hadOwnSetVolume = Object.hasOwn(player, 'setVolume');
  const lockedSetVolume = (): void => undefined;

  let stopControls: (() => void) | undefined;
  const restore = (): void => {
    try {
      stopControls?.();
      if (player.setVolume === lockedSetVolume) {
        if (hadOwnSetVolume) player.setVolume = originalSetVolume;
        else Reflect.deleteProperty(player, 'setVolume');
      }
      if (player.setVolume === originalSetVolume) originalSetVolume.call(player, savedVolume);
    } catch {
      // IVS may already have released the old player.
    } finally {
      forcedVideos.delete(video);
    }
  };

  forcedVideos.add(video);
  try {
    originalSetVolume.call(player, 1);
    if (player.setVolume !== originalSetVolume) throw new Error('The volume control changed during activation.');
    player.setVolume = lockedSetVolume;
    if (player.setVolume !== lockedSetVolume) throw new Error('The player rejected the volume lock.');
    stopControls = hideVolumeControls(video, host);
    return restore;
  } catch (error) {
    restore();
    throw error;
  }
}

function hideVolumeControls(video: HTMLVideoElement, host: HTMLElement): () => void {
  return watchReactComponents<NativeVolumeControlProps, HTMLElement>({
    document: video.ownerDocument,
    prop: 'isVolumeSliding',
    identify: (fiber) => {
      const props = fiber.memoizedProps;
      if (
        typeof props?.volume !== 'number' ||
        typeof props.isVolumeSliding !== 'boolean' ||
        typeof props.setVolume !== 'function' ||
        !findFiberParent(fiber, (parent) => parent.stateNode === host, 60)
      ) {
        return null;
      }
      const element = getReactHost(fiber);
      return element ? { key: '', data: element } : null;
    },
    hook: (_fiber, element) => {
      const previousDisplay = element.style.getPropertyValue('display');
      const previousPriority = element.style.getPropertyPriority('display');
      element.style.setProperty('display', 'none', 'important');

      return (): void => {
        if (element.style.getPropertyValue('display') !== 'none') return;
        if (previousDisplay) element.style.setProperty('display', previousDisplay, previousPriority);
        else element.style.removeProperty('display');
      };
    },
  });
}
