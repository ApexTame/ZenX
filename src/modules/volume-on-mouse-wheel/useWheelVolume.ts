import { useEffect, useState } from 'react';
import { asRecord } from '~/common/objects';
import { findReactComponent, getReactFiber } from '~/composables/UseReactHook';
import { getNativePlayer } from '~/composables/usePlayerHost';

interface NativeVolumeControl {
  volume: number;
  setVolume: (value: number[]) => void;
}

interface NativeVolumePlayer {
  getVolume: () => number;
  isMuted: () => boolean;
  setVolume: (value: number) => void;
  setMuted: (muted: boolean) => void;
}

const defaultVolumeStep = 0.02;
let volumeStep = defaultVolumeStep;

function clampVolume(volume: number): number {
  return Math.min(1, Math.max(0, volume));
}

function getNextVolume(current: number, deltaY: number, step = defaultVolumeStep): number {
  if (!Number.isFinite(current) || !Number.isFinite(step) || step <= 0 || deltaY === 0) return current;
  return Number(clampVolume(current + (deltaY < 0 ? step : -step)).toFixed(4));
}

export function setVolumeStep(percent: number): void {
  volumeStep = Number.isFinite(percent) ? clampVolume(percent / 100) : defaultVolumeStep;
}

function isVolumePlayer(value: unknown): value is NativeVolumePlayer {
  const player = asRecord(value);
  return (
    typeof player?.getVolume === 'function' &&
    typeof player.isMuted === 'function' &&
    typeof player.setVolume === 'function' &&
    typeof player.setMuted === 'function'
  );
}

function getVolumeControl(player: HTMLElement): NativeVolumeControl | null {
  const root = getReactFiber(player);
  if (!root) return null;
  const matches = (fiber: { memoizedProps: NativeVolumeControl | null }): boolean =>
    typeof fiber.memoizedProps?.volume === 'number' && typeof fiber.memoizedProps.setVolume === 'function';
  return (
    findReactComponent<NativeVolumeControl>(matches, root)?.memoizedProps ??
    (root.alternate ? findReactComponent<NativeVolumeControl>(matches, root.alternate)?.memoizedProps : null) ??
    null
  );
}

export function useWheelVolume(player: HTMLElement, video: HTMLVideoElement) {
  const [popup, setPopup] = useState({ percentage: 0, visible: false });
  useEffect(() => {
    const pageWindow = player.ownerDocument.defaultView;
    if (!pageWindow) return;
    let accumulatedDelta = 0;
    let lastWheelAt = 0;
    let hideTimer = 0;
    let nativePlayer = getNativePlayer(video, isVolumePlayer);
    let setNativeVolume = getVolumeControl(player)?.setVolume;
    const onWheel = (event: WheelEvent): void => {
      if (event.cancelable) event.preventDefault();
      event.stopImmediatePropagation();
      if (!video.isConnected || event.deltaY === 0) return;
      const now = pageWindow.performance.now();
      const deltaY = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 16 : event.deltaY;
      if (now - lastWheelAt > 180 || Math.sign(accumulatedDelta) !== Math.sign(deltaY)) accumulatedDelta = 0;
      lastWheelAt = now;
      accumulatedDelta += deltaY;
      if (Math.abs(accumulatedDelta) < 20) return;
      nativePlayer ??= getNativePlayer(video, isVolumePlayer);
      setNativeVolume ??= getVolumeControl(player)?.setVolume;
      const currentVolume = nativePlayer?.getVolume() ?? video.volume;
      const volume = getNextVolume(currentVolume, accumulatedDelta, volumeStep);
      const muted = nativePlayer?.isMuted() ?? video.muted;
      const preserveMute = muted && !pageWindow.navigator.userActivation?.hasBeenActive;
      const nextMuted = volume === 0 || preserveMute;
      accumulatedDelta = 0;
      if (volume !== currentVolume || muted !== nextMuted) {
        if (setNativeVolume && !preserveMute) {
          setNativeVolume([volume * 100]);
          if (volume === 0) nativePlayer?.setVolume(0);
        } else if (nativePlayer) {
          nativePlayer.setVolume(volume);
          nativePlayer.setMuted(nextMuted);
        } else {
          video.volume = volume;
          video.muted = nextMuted;
        }
      }
      const percentage = Math.round(volume * 100);
      setPopup((current) =>
        current.visible && current.percentage === percentage ? current : { percentage, visible: true },
      );
      pageWindow.clearTimeout(hideTimer);
      hideTimer = pageWindow.setTimeout(() => {
        setPopup((current) => (current.visible ? { ...current, visible: false } : current));
      }, 900);
    };
    player.addEventListener('wheel', onWheel, { capture: true, passive: false });
    return (): void => {
      player.removeEventListener('wheel', onWheel, true);
      pageWindow.clearTimeout(hideTimer);
    };
  }, [player, video]);
  return popup;
}
