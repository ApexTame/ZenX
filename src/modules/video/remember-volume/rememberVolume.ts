import { findFiberParent, getReactFiber, watchReactComponents } from '~/composables/UseReactHook';
import { createObjectId, getPlayerHost, hasMethods } from '~/composables/usePlayerHost';
import {
  readModuleSetting,
  setModuleSetting,
  subscribeModuleSetting,
  waitForModuleSettingsHydration,
} from '~/db/moduleSettings';
import { log } from '~/lib/logger';
import { isGainWheelEvent } from '~/modules/video/audio-compressor/compressorSession';
import { isCompressorVolumeForced } from '~/modules/video/audio-compressor/compressorVolume';

interface VolumePlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getVolume: () => number;
  setVolume: (volume: number) => void;
  isMuted: () => boolean;
  setMuted: (muted: boolean) => void;
  addEventListener: (event: string, listener: () => void) => void;
  removeEventListener: (event: string, listener: () => void) => void;
}

interface PlayerProps {
  videoPlayer?: unknown;
  isCarousel?: boolean;
}

interface VolumeControl {
  volume: number;
  isVolumeSliding: boolean;
  setVolume: (volume: number[]) => void;
}

const volumeSetting = 'remember-volume-value';
const restoreInterval = 250;
const restoreAttempts = 40;

function parseVolume(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
    ? Math.round(value * 100) / 100
    : null;
}

const volumePlayerMethods = [
  'getHTMLVideoElement',
  'getVolume',
  'setVolume',
  'isMuted',
  'setMuted',
  'addEventListener',
  'removeEventListener',
] as const;

export function startRememberVolume(pageDocument: Document = document): () => void {
  const pageWindow = pageDocument.defaultView;
  if (!pageWindow) return (): void => {};

  const saved = {
    remembered: parseVolume(readModuleSetting(volumeSetting)),
    pending: null as number | null,
    saveTimer: 0,
    stopped: false,
    stopPlayers: (): void => {},
  };
  const identify = createObjectId();

  const flush = (): void => {
    pageWindow.clearTimeout(saved.saveTimer);
    saved.saveTimer = 0;
    if (saved.pending === null) return;
    const volume = saved.pending;
    saved.pending = null;
    setModuleSetting(volumeSetting, volume).catch((error: unknown) => {
      log.warn('Could not save the remembered volume.', error);
    });
  };
  const remember = (value: unknown): void => {
    const volume = parseVolume(value);
    if (volume === null || volume === saved.remembered) return;
    saved.remembered = volume;
    saved.pending = volume;
    if (saved.saveTimer) return;
    flush();
    saved.saveTimer = pageWindow.setTimeout(flush, 300);
  };
  const stopSetting = subscribeModuleSetting(volumeSetting, (value): void => {
    if (saved.pending === null) saved.remembered = parseVolume(value);
  });

  const watchPlayers = (): (() => void) =>
    watchReactComponents<PlayerProps, { player: VolumePlayer; host: HTMLElement }>({
      document: pageDocument,
      prop: 'videoPlayer',
      identify: (fiber) => {
        const props = fiber.memoizedProps;
        if (props?.isCarousel !== false || !hasMethods<VolumePlayer>(props.videoPlayer, volumePlayerMethods))
          return null;
        const player = props.videoPlayer;
        const video = player.getHTMLVideoElement();
        if (!(video instanceof HTMLVideoElement) || !video.isConnected) return null;
        const host = getPlayerHost(video);
        if (!host) return null;
        return {
          key: `${pageDocument.location.pathname}:${identify(player)}:${identify(video)}:${identify(host)}`,
          data: { player, host },
        };
      },
      hook: (_fiber, { player, host }) => {
        const video = player.getHTMLVideoElement();
        const state = {
          path: pageDocument.location.pathname,
          disposed: false,
          restoring: false,
          restoreTimer: 0,
          attempts: 0,
          stableChecks: 0,
          control: null as Pick<VolumeControl, 'setVolume'> | null,
        };
        const syncControl = (): void => {
          if (!state.control || isCompressorVolumeForced(video)) return;
          const muted = player.isMuted();
          if (muted && !pageWindow.navigator.userActivation?.hasBeenActive) return;
          const volume = player.getVolume();
          state.control.setVolume([Math.round(volume * 100)]);
          if (volume === 0 && player.getVolume() !== 0) player.setVolume(0);
          if (player.isMuted() !== muted) player.setMuted(muted);
        };
        const stopRestore = (): void => {
          pageWindow.clearTimeout(state.restoreTimer);
          state.restoreTimer = 0;
          state.restoring = false;
        };
        const restore = (): void => {
          state.restoreTimer = 0;
          if (state.disposed || isCompressorVolumeForced(video)) {
            stopRestore();
            return;
          }
          state.attempts += 1;
          try {
            const volume = player.getVolume();
            if (
              saved.remembered !== null &&
              (parseVolume(volume) === null || Math.abs(volume - saved.remembered) > 0.0001)
            ) {
              state.stableChecks = 0;
              player.setVolume(saved.remembered);
              syncControl();
            } else {
              state.stableChecks = video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA ? state.stableChecks + 1 : 0;
              if (state.stableChecks >= 3) {
                stopRestore();
                if (saved.remembered === null) remember(volume);
              }
            }
          } catch {
            // A loading IVS player may reject reads or writes until a later attempt.
            state.stableChecks = 0;
          }
          if (!state.restoring || state.restoreTimer) return;
          if (state.attempts >= restoreAttempts) stopRestore();
          else state.restoreTimer = pageWindow.setTimeout(restore, restoreInterval);
        };
        const restart = (): void => {
          stopRestore();
          state.path = pageDocument.location.pathname;
          state.restoring = true;
          state.attempts = 0;
          state.stableChecks = 0;
          restore();
        };
        const onVolumeChange = (): void => {
          if (state.disposed || isCompressorVolumeForced(video)) return;
          if (state.path !== pageDocument.location.pathname) restart();
          if (state.restoring) state.stableChecks = 0;
          else remember(player.getVolume());
        };
        const onMuteChange = (): void => {
          if (!state.disposed && !player.isMuted()) syncControl();
        };

        const onVolumeInput = (event: Event): void => {
          const target = event.target;
          if (!(target instanceof Element) || !host.contains(target)) return;
          if (event.type === 'wheel') {
            const wheel = event as WheelEvent;
            if (isGainWheelEvent(host, wheel)) return;
            const { deltaY } = wheel;
            if (!Number.isFinite(deltaY) || deltaY === 0 || readModuleSetting('volume-on-mouse-wheel') !== true) return;
          }
          if (
            event.type === 'keydown' &&
            !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(
              (event as KeyboardEvent).key,
            )
          )
            return;
          if (
            event.type === 'wheel' ||
            findFiberParent<VolumeControl>(
              getReactFiber(target),
              (fiber) =>
                typeof fiber.memoizedProps?.isVolumeSliding === 'boolean' &&
                typeof fiber.memoizedProps.setVolume === 'function',
              60,
            )
          )
            stopRestore();
        };
        let previousSetter: VolumeControl['setVolume'] | null = null;
        const watchControl = (): (() => void) =>
          watchReactComponents<VolumeControl, VolumeControl>({
            document: pageDocument,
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
              return { key: `${identify(props.setVolume)}:${props.volume}:${props.isVolumeSliding}`, data: props };
            },
            hook: (_controlFiber, control) => {
              const firstControl = previousSetter !== control.setVolume;
              const binding = { setVolume: control.setVolume };
              state.control = binding;
              try {
                if (!isCompressorVolumeForced(video)) {
                  if (control.isVolumeSliding) stopRestore();
                  if (firstControl && !control.isVolumeSliding) syncControl();
                  else if (!state.restoring && parseVolume(control.volume) === parseVolume(player.getVolume()))
                    remember(control.volume);
                }
              } catch {
                // Keep the control attached while IVS becomes ready.
              }
              return (): void => {
                if (state.control === binding) state.control = null;
              };
            },
            afterSync: () => {
              // A changed volume or sliding state rehooks the same setter in one scan.
              previousSetter = state.control?.setVolume ?? null;
            },
          });

        const listeners = [
          ['PlayerVolumeChanged', onVolumeChange],
          ['PlayerMutedChanged', onMuteChange],
        ] as const;
        let stopControl: (() => void) | undefined;
        const dispose = (): void => {
          state.disposed = true;
          stopRestore();
          stopControl?.();
          previousSetter = null;
          video.removeEventListener('loadstart', restart);
          video.removeEventListener('loadedmetadata', restart);
          host.removeEventListener('pointerdown', onVolumeInput, true);
          host.removeEventListener('keydown', onVolumeInput, true);
          pageDocument.removeEventListener('wheel', onVolumeInput, true);
          for (const [event, listener] of listeners) {
            try {
              player.removeEventListener(event, listener);
            } catch {
              // A released player may already have dropped this listener.
            }
          }
        };
        try {
          for (const [event, listener] of listeners) player.addEventListener(event, listener);
          video.addEventListener('loadstart', restart);
          video.addEventListener('loadedmetadata', restart);
          host.addEventListener('pointerdown', onVolumeInput, true);
          host.addEventListener('keydown', onVolumeInput, true);
          pageDocument.addEventListener('wheel', onVolumeInput, { capture: true, passive: true });
          restart();
          stopControl = watchControl();
          return dispose;
        } catch (error) {
          dispose();
          throw error;
        }
      },
    });
  waitForModuleSettingsHydration().then((): void => {
    if (saved.stopped) return;
    saved.remembered = parseVolume(readModuleSetting(volumeSetting));
    saved.stopPlayers = watchPlayers();
  });
  pageWindow.addEventListener('pagehide', flush);
  return (): void => {
    saved.stopped = true;
    saved.stopPlayers();
    stopSetting();
    pageWindow.removeEventListener('pagehide', flush);
    flush();
  };
}
