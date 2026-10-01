import { useEffect, useState } from 'react';
import { findReactComponent } from '~/composables/UseReactHook';
import { getPlayerFiber } from '~/composables/usePlayerHost';
interface NativeVolumeControl {
  volume: number;
  setVolume: (value: number[]) => void;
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

function applyWheelVolume(video: HTMLVideoElement, deltaY: number): number {
  const root = getPlayerFiber(video);
  const control = root
    ? findReactComponent<NativeVolumeControl>(
        (fiber) =>
          typeof fiber.memoizedProps?.volume === 'number' && typeof fiber.memoizedProps.setVolume === 'function',
        root,
      )?.memoizedProps
    : null;
  const currentVolume = control?.volume ?? video.volume;
  const nextVolume = getNextVolume(currentVolume, deltaY, volumeStep);
  if (nextVolume === currentVolume) return nextVolume;
  control?.setVolume([nextVolume * 100]);
  video.volume = nextVolume;
  video.muted = nextVolume === 0;
  return nextVolume;
}

export function useWheelVolume(player: HTMLElement, video: HTMLVideoElement) {
  const [popup, setPopup] = useState({ percentage: 0, visible: false });
  useEffect(() => {
    const pageWindow = player.ownerDocument.defaultView;
    if (!pageWindow) return;
    let accumulatedDelta = 0;
    let lastWheelAt = 0;
    let hideTimer = 0;
    const onWheel = (event: WheelEvent): void => {
      if (event.cancelable) event.preventDefault();
      event.stopImmediatePropagation();
      if (!video.isConnected || event.deltaY === 0) return;
      const now = performance.now();
      const deltaY = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 16 : event.deltaY;
      if (now - lastWheelAt > 180 || Math.sign(accumulatedDelta) !== Math.sign(deltaY)) accumulatedDelta = 0;
      lastWheelAt = now;
      accumulatedDelta += deltaY;
      if (Math.abs(accumulatedDelta) < 20) return;
      const volume = applyWheelVolume(video, accumulatedDelta);
      accumulatedDelta = 0;
      setPopup({ percentage: Math.round(volume * 100), visible: true });
      pageWindow.clearTimeout(hideTimer);
      hideTimer = pageWindow.setTimeout(() => setPopup((current) => ({ ...current, visible: false })), 900);
    };
    player.addEventListener('wheel', onWheel, { capture: true, passive: false });
    return (): void => {
      player.removeEventListener('wheel', onWheel, true);
      pageWindow.clearTimeout(hideTimer);
    };
  }, [player, video]);
  return popup;
}
