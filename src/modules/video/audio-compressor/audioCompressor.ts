import { watchReactComponents } from '~/composables/UseReactHook';
import { createObjectId, getPlayerHost, hasMethods } from '~/composables/usePlayerHost';
import { readModuleSetting, subscribeModuleSetting, subscribeModuleSettingPreview } from '~/db/moduleSettings';
import { createCompressorPlayer } from '~/modules/video/audio-compressor/compressorPlayer';
import type { CompressorConfiguration, CompressorPlayer } from '~/modules/video/audio-compressor/compressorPlayer';
import type { CompressorNativePlayer } from '~/modules/video/audio-compressor/compressorVolume';

const nativePlayerMethods = ['getHTMLVideoElement', 'getVolume', 'setVolume', 'setMuted'] as const;

let configuration: CompressorConfiguration = {
  enabledByDefault: false,
  shortcut: '',
  gainEnabled: false,
  forceVolume: false,
  gain: 1,
  minGain: 0,
  maxGain: 2,
  gainScroll: 0,
  scrollStep: 0.05,
  threshold: -50,
  knee: 40,
  ratio: 12,
  attack: 0,
  release: 0.25,
};

const players = new WeakMap<HTMLVideoElement, CompressorPlayer>();
const mounted = new Map<CompressorPlayer, number>();

export function getCompressorShortcut(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>,
): string {
  const key = event.key === ' ' ? 'space' : event.key === '+' ? 'plus' : event.key.toLowerCase();
  return [event.ctrlKey && 'ctrl', event.altKey && 'alt', event.shiftKey && 'shift', event.metaKey && 'meta', key]
    .filter(Boolean)
    .join('+');
}

export function getCompressorPlayer(video: HTMLVideoElement): CompressorPlayer {
  let player = players.get(video);
  if (!player) {
    player = createCompressorPlayer(video, configuration);
    players.set(video, player);
  }
  return player;
}

export function updateAudioCompressor(update: Partial<CompressorConfiguration>): void {
  configuration = { ...configuration, ...update };
  mounted.forEach((_owners, player) => player.updateConfiguration(configuration));
}

export function startAudioCompressor(pageDocument: Document = document): () => void {
  const identify = createObjectId();
  const stopPlayers = watchReactComponents<
    { videoPlayer?: unknown },
    { native: CompressorNativePlayer; video: HTMLVideoElement; host: HTMLElement }
  >({
    document: pageDocument,
    identify: (fiber) => {
      const native = fiber.memoizedProps?.videoPlayer;
      if (!hasMethods<CompressorNativePlayer>(native, nativePlayerMethods)) return null;
      const video = native.getHTMLVideoElement();
      if (!(video instanceof HTMLVideoElement) || !video.isConnected || video.id !== 'video-player') return null;
      const host = getPlayerHost(video);
      return host
        ? { key: `${identify(native)}:${identify(video)}:${identify(host)}`, data: { native, video, host } }
        : null;
    },
    hook: (_fiber, { native, video, host }) => {
      const player = getCompressorPlayer(video);
      const owners = mounted.get(player) ?? 0;
      if (!owners) {
        player.updateConfiguration(configuration);
        player.bind(native, host);
      }
      mounted.set(player, owners + 1);
      return (): void => {
        const remaining = (mounted.get(player) ?? 1) - 1;
        if (remaining) mounted.set(player, remaining);
        else {
          mounted.delete(player);
          player.unbind();
        }
      };
    },
  });

  const updateStep = (value: unknown): void => {
    updateAudioCompressor({
      scrollStep: typeof value === 'number' && Number.isFinite(value) ? Math.max(1, Math.min(10, value)) / 100 : 0.05,
    });
  };
  updateStep(readModuleSetting('volume-on-mouse-wheel-step'));
  const stopStep = subscribeModuleSetting('volume-on-mouse-wheel-step', updateStep);
  const stopPreview = subscribeModuleSettingPreview('volume-on-mouse-wheel-step', updateStep);

  const onWheel = (event: WheelEvent): void => {
    for (const player of mounted.keys()) {
      if (player.contains(event.target) && player.handleWheel(event)) return;
    }
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    const target = event.target;
    if (
      event.repeat ||
      (target instanceof HTMLElement &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)))
    )
      return;
    const key = getCompressorShortcut(event);
    if (!configuration.shortcut || key !== configuration.shortcut.toLowerCase()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    mounted.forEach((_owners, player) => player.toggle());
  };

  const events = new AbortController();
  const { signal } = events;
  pageDocument.addEventListener('wheel', onWheel, { signal, capture: true, passive: false });
  pageDocument.addEventListener('keydown', onKeyDown, { signal, capture: true });

  return (): void => {
    stopPlayers();
    stopStep();
    stopPreview();
    events.abort();
  };
}
