import { mountVolumePopup } from '~/modules/volume-on-mouse-wheel/mountVolumePopup';

interface VolumeTarget {
  player: HTMLElement;
  video: HTMLVideoElement;
}

interface NativeVolumeSlider {
  root: HTMLElement;
  thumb: HTMLElement;
}

const defaultVolumeStep = 0.02;
const wheelThreshold = 20;
let volumeStep = defaultVolumeStep;

function findVideo(pageDocument: Document): HTMLVideoElement | null {
  const playerVideo = pageDocument.querySelector<HTMLVideoElement>('#video-player');
  if (playerVideo?.isConnected) return playerVideo;

  return pageDocument.querySelector<HTMLVideoElement>('video');
}

function findVolumeTarget(pageDocument: Document): VolumeTarget | null {
  const video = findVideo(pageDocument);
  const player = video?.closest<HTMLElement>('#injected-channel-player');
  return video && player ? { player, video } : null;
}

function clampVolume(volume: number): number {
  return Math.min(1, Math.max(0, volume));
}

function findNativeVolumeSlider(player: HTMLElement): NativeVolumeSlider | null {
  const thumb = player.querySelector<HTMLElement>('[aria-label="Volume"]');
  if (!thumb) return null;

  let ancestor = thumb.parentElement;
  let root: HTMLElement | null = null;

  while (ancestor && ancestor !== player) {
    if (ancestor.matches('[data-orientation="horizontal"]')) root = ancestor;
    ancestor = ancestor.parentElement;
  }

  return root ? { root, thumb } : null;
}

function readNativeVolume(slider: NativeVolumeSlider | null): number | null {
  if (!slider) return null;

  const value = Number(slider.thumb.getAttribute('aria-valuenow'));
  const maximum = Number(slider.thumb.getAttribute('aria-valuemax'));
  return Number.isFinite(value) && maximum > 0 ? clampVolume(value / maximum) : null;
}

function restoreStyle(element: HTMLElement, style: string | null): void {
  if (style === null) element.removeAttribute('style');
  else element.setAttribute('style', style);
}

function dispatchNativeVolume(slider: NativeVolumeSlider, volume: number): boolean {
  const pageWindow = slider.root.ownerDocument.defaultView;
  const wrapper = slider.root.parentElement;
  if (!pageWindow?.PointerEvent || !wrapper) return false;

  const wrapperStyle = wrapper.getAttribute('style');
  if (slider.root.getBoundingClientRect().width === 0) {
    wrapper.style.setProperty('display', 'flex', 'important');
    wrapper.style.position = 'absolute';
    wrapper.style.visibility = 'hidden';
  }

  const bounds = slider.root.getBoundingClientRect();
  if (bounds.width === 0) {
    restoreStyle(wrapper, wrapperStyle);
    return false;
  }

  let captured = false;
  const pointerMethods = {
    hasPointerCapture: Object.getOwnPropertyDescriptor(slider.root, 'hasPointerCapture'),
    releasePointerCapture: Object.getOwnPropertyDescriptor(slider.root, 'releasePointerCapture'),
    setPointerCapture: Object.getOwnPropertyDescriptor(slider.root, 'setPointerCapture'),
  };

  Object.defineProperties(slider.root, {
    hasPointerCapture: { configurable: true, value: (): boolean => captured },
    releasePointerCapture: { configurable: true, value: (): void => void (captured = false) },
    setPointerCapture: { configurable: true, value: (): void => void (captured = true) },
  });

  const clientX = bounds.left + bounds.width * volume;
  const eventOptions: PointerEventInit = {
    bubbles: true,
    cancelable: true,
    clientX,
    clientY: bounds.top + bounds.height / 2,
    pointerId: 1,
    pointerType: 'mouse',
  };

  try {
    slider.root.dispatchEvent(new pageWindow.PointerEvent('pointerdown', { ...eventOptions, buttons: 1 }));
    slider.root.dispatchEvent(new pageWindow.PointerEvent('pointerup', eventOptions));
  } finally {
    Object.entries(pointerMethods).forEach(([name, descriptor]): void => {
      if (descriptor) Object.defineProperty(slider.root, name, descriptor);
      else delete slider.root[name as keyof HTMLElement];
    });
    restoreStyle(wrapper, wrapperStyle);
  }

  return true;
}

export function getNextVolume(current: number, deltaY: number, step: number = defaultVolumeStep): number {
  if (!Number.isFinite(current) || !Number.isFinite(step) || step <= 0 || deltaY === 0) return current;

  const direction = deltaY < 0 ? 1 : -1;
  return Number(clampVolume(current + direction * step).toFixed(4));
}

export function setVolumeStep(percent: number): void {
  volumeStep = Number.isFinite(percent) ? clampVolume(percent / 100) : defaultVolumeStep;
}

function applyVolume(target: VolumeTarget, deltaY: number): number {
  const slider = findNativeVolumeSlider(target.player);
  const currentVolume = readNativeVolume(slider) ?? target.video.volume;
  const nextVolume = getNextVolume(currentVolume, deltaY, volumeStep);
  if (nextVolume === currentVolume) return nextVolume;

  if (slider) dispatchNativeVolume(slider, nextVolume);
  target.video.volume = nextVolume;
  target.video.muted = nextVolume === 0;
  return nextVolume;
}

function attachVolumeWheel(target: VolumeTarget): () => void {
  const popup = mountVolumePopup(target.player);
  let accumulatedDelta = 0;
  let lastWheelAt = 0;

  const onWheel = (event: WheelEvent): void => {
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    if (!target.video.isConnected || event.deltaY === 0) return;

    const now = performance.now();
    const deltaY = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 16 : event.deltaY;
    if (now - lastWheelAt > 180 || Math.sign(accumulatedDelta) !== Math.sign(deltaY)) accumulatedDelta = 0;
    lastWheelAt = now;
    accumulatedDelta += deltaY;

    if (Math.abs(accumulatedDelta) < wheelThreshold) return;

    const nextVolume = applyVolume(target, accumulatedDelta);
    accumulatedDelta = 0;
    popup.show(nextVolume);
  };

  const listenerOptions: AddEventListenerOptions = { capture: true, passive: false };
  target.player.addEventListener('wheel', onWheel, listenerOptions);

  return (): void => {
    target.player.removeEventListener('wheel', onWheel, listenerOptions);
    popup.remove();
  };
}

export function startVolumeOnMouseWheel(pageDocument: Document = document): () => void {
  const pageWindow = pageDocument.defaultView;
  if (!pageWindow || !pageDocument.documentElement) return (): void => undefined;

  let mountedTarget: VolumeTarget | null = null;
  let detach: (() => void) | null = null;
  let frame = 0;

  const synchronize = (): void => {
    frame = 0;
    const nextTarget = findVolumeTarget(pageDocument);
    if (nextTarget?.player === mountedTarget?.player && nextTarget?.video === mountedTarget?.video) return;

    detach?.();
    detach = nextTarget ? attachVolumeWheel(nextTarget) : null;
    mountedTarget = nextTarget;
  };

  const schedule = (): void => {
    if (!frame) frame = pageWindow.requestAnimationFrame(synchronize);
  };

  synchronize();
  const observer = new pageWindow.MutationObserver(schedule);
  observer.observe(pageDocument.documentElement, { childList: true, subtree: true });
  pageWindow.addEventListener('popstate', schedule);

  return (): void => {
    observer.disconnect();
    if (frame) pageWindow.cancelAnimationFrame(frame);
    pageWindow.removeEventListener('popstate', schedule);
    detach?.();
    detach = null;
    mountedTarget = null;
  };
}
