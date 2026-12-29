import { findFiberParent, watchReactHost } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';

export function watchPlayerVideo(pageDocument: Document, mount: (video: HTMLVideoElement) => () => void): () => void {
  return watchReactHost(
    (props, fiber) => fiber.type === 'video' && props.id === 'video-player',
    (host) => (host instanceof HTMLVideoElement ? mount(host) : (): void => undefined),
    { document: pageDocument, id: 'video-player' },
  );
}

export function readPlayableBuffer(video: HTMLVideoElement): number | null {
  const { buffered, currentTime } = video;
  for (let index = 0; index < buffered.length; index += 1) {
    if (buffered.start(index) > currentTime) break;
    const end = buffered.end(index);
    if (currentTime <= end) return end - currentTime;
  }
  return null;
}

export interface PlayerQuality {
  height: number;
  framerate?: number;
  bitrate?: number;
}

export interface QualityPlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getQualities: () => PlayerQuality[];
  getQuality: () => PlayerQuality | null;
  isAutoQualityMode: () => boolean;
  setQuality: (quality: PlayerQuality) => void;
}

export const qualityReadMethods = ['getHTMLVideoElement', 'getQualities', 'getQuality', 'isAutoQualityMode'] as const;

export interface AudioPlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getVolume: () => number;
  setVolume: (volume: number) => void;
  setMuted: (muted: boolean) => void;
}

export interface VolumePlayer extends AudioPlayer {
  isMuted: () => boolean;
}

export const audioPlayerMethods = ['getHTMLVideoElement', 'getVolume', 'setVolume', 'setMuted'] as const;
export const volumePlayerMethods = [...audioPlayerMethods, 'isMuted'] as const;

export interface VolumePlayerProps {
  videoPlayer?: unknown;
  isCarousel?: boolean;
}

export interface VolumeControl {
  volume: number;
  isVolumeSliding: boolean;
  setVolume: (volume: number[]) => void;
}

export function getVolumeControl(fiber: ReactFiber<VolumeControl>, host: HTMLElement): VolumeControl | null {
  const props = fiber.memoizedProps;
  if (
    typeof props?.volume !== 'number' ||
    typeof props.isVolumeSliding !== 'boolean' ||
    typeof props.setVolume !== 'function' ||
    !findFiberParent(fiber, (parent) => parent.stateNode === host, 60)
  )
    return null;
  return props;
}
