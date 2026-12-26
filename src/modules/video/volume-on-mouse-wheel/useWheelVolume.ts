import { useEffect, useRef } from 'react';
import { findFiberParent, watchReactComponents } from '~/composables/UseReactHook';
import { createObjectId } from '~/composables/usePlayerHost';
import { readModuleSetting, subscribeModuleSetting, subscribeModuleSettingPreview } from '~/db/moduleSettings';
import { isGainWheelEvent } from '~/modules/video/audio-compressor/compressorSession';
import { isCompressorVolumeForced } from '~/modules/video/audio-compressor/compressorVolume';

export interface VolumePlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getVolume: () => number;
  isMuted: () => boolean;
  setVolume: (volume: number) => void;
  setMuted: (muted: boolean) => void;
}

interface VolumeControl {
  volume: number;
  isVolumeSliding: boolean;
  setVolume: (volume: number[]) => void;
}

const stepSetting = 'volume-on-mouse-wheel-step';
const updateInterval = 16;
const nativeUpdateInterval = 50;
const wheelThreshold = 20;

export function useWheelVolume(host: HTMLElement, player: VolumePlayer) {
  const popupRef = useRef<HTMLDivElement>(null);
  const valueRef = useRef<HTMLSpanElement>(null);
  const fillRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const pageWindow = host.ownerDocument.defaultView;
    const popup = popupRef.current;
    const label = valueRef.current;
    const fill = fillRef.current;
    if (!pageWindow || !popup || !label || !fill) return;

    const video = player.getHTMLVideoElement();
    let step = 0.05;
    let delta = 0;
    let lastWheelAt = 0;
    let lastUpdateAt = -Infinity;
    let pendingVolume: number | null = null;
    let updateTimer = 0;
    let hideTimer = 0;
    let nativeTimer = 0;
    let setNativeVolume: VolumeControl['setVolume'] | null = null;

    const updateStep = (value: unknown): void => {
      step = typeof value === 'number' && Number.isFinite(value) ? Math.min(10, Math.max(1, value)) / 100 : 0.05;
    };
    updateStep(readModuleSetting(stepSetting));
    const stopSetting = subscribeModuleSetting(stepSetting, updateStep);
    const stopPreview = subscribeModuleSettingPreview(stepSetting, updateStep);

    const identify = createObjectId();
    const stopControl = watchReactComponents<VolumeControl, VolumeControl>({
      document: host.ownerDocument,
      prop: 'isVolumeSliding',
      identify: (fiber) => {
        const props = fiber.memoizedProps;
        if (
          typeof props?.volume !== 'number' ||
          typeof props.isVolumeSliding !== 'boolean' ||
          typeof props.setVolume !== 'function' ||
          !findFiberParent(fiber, (parent) => parent.stateNode === host, 60)
        )
          return null;
        return { key: String(identify(props.setVolume)), data: props };
      },
      hook: (_fiber, control) => {
        if (!isCompressorVolumeForced(video)) {
          const volume = player.getVolume();
          const muted = player.isMuted();
          if (
            Math.round(control.volume * 100) !== Math.round(volume * 100) &&
            (!muted || pageWindow.navigator.userActivation?.hasBeenActive)
          ) {
            control.setVolume([Math.round(volume * 100)]);
            if (player.isMuted() !== muted) player.setMuted(muted);
          }
        }
        setNativeVolume = control.setVolume;
        return (): void => {
          if (setNativeVolume === control.setVolume) setNativeVolume = null;
        };
      },
    });

    const syncNativeVolume = (): void => {
      nativeTimer = 0;
      if (isCompressorVolumeForced(video)) return;
      if (!setNativeVolume || !video.isConnected) return;
      const volume = player.getVolume();
      const muted = player.isMuted();
      if (muted && !pageWindow.navigator.userActivation?.hasBeenActive) return;
      setNativeVolume([Math.round(volume * 100)]);
      if (volume === 0 && player.getVolume() !== 0) player.setVolume(0);
      if (player.isMuted() !== muted) player.setMuted(muted);
    };

    const applyVolume = (): void => {
      updateTimer = 0;
      const volume = pendingVolume;
      pendingVolume = null;
      if (volume === null || !video.isConnected || isCompressorVolumeForced(video)) return;

      lastUpdateAt = pageWindow.performance.now();
      const preserveMute = player.isMuted() && !pageWindow.navigator.userActivation?.hasBeenActive;
      if (Math.abs(player.getVolume() - volume) > 0.0001) {
        player.setVolume(volume);
        if (!nativeTimer) nativeTimer = pageWindow.setTimeout(syncNativeVolume, nativeUpdateInterval);
      }
      const muted = volume === 0 || preserveMute;
      if (player.isMuted() !== muted) player.setMuted(muted);

      const percentage = Math.round(volume * 100);
      if (label.textContent !== `${percentage}%`) {
        label.textContent = `${percentage}%`;
        fill.style.transform = `translateX(${percentage - 100}%)`;
      }
      popup.dataset.visible = '';
      pageWindow.clearTimeout(hideTimer);
      hideTimer = pageWindow.setTimeout(() => delete popup.dataset.visible, 900);
    };

    const onWheel = (event: WheelEvent): void => {
      if (!video.isConnected || event.deltaY === 0 || !Number.isFinite(event.deltaY) || isCompressorVolumeForced(video))
        return;
      if (isGainWheelEvent(host, event)) return;
      if (event.cancelable) event.preventDefault();
      event.stopImmediatePropagation();

      const now = pageWindow.performance.now();
      const unit =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 16
          : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? wheelThreshold
            : 1;
      const distance = event.deltaY * unit;
      if (now - lastWheelAt > 180 || Math.sign(distance) !== Math.sign(delta)) delta = 0;
      lastWheelAt = now;
      delta += distance;
      if (Math.abs(delta) < wheelThreshold) return;

      const currentVolume = pendingVolume ?? player.getVolume();
      pendingVolume = Number(Math.min(1, Math.max(0, currentVolume + (delta < 0 ? step : -step))).toFixed(4));
      delta = 0;
      if (!updateTimer) {
        const delay = updateInterval - (now - lastUpdateAt);
        if (delay <= 0) applyVolume();
        else updateTimer = pageWindow.setTimeout(applyVolume, delay);
      }
    };

    host.addEventListener('wheel', onWheel, { capture: true, passive: false });
    return (): void => {
      host.removeEventListener('wheel', onWheel, true);
      pageWindow.clearTimeout(updateTimer);
      pageWindow.clearTimeout(hideTimer);
      pageWindow.clearTimeout(nativeTimer);
      stopControl();
      stopPreview();
      stopSetting();
    };
  }, [host, player]);

  return { popupRef, valueRef, fillRef };
}
