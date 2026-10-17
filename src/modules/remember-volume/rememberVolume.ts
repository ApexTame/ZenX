import { asRecord } from '~/common/objects';
import { findFiberParent, getReactFiber, watchReactComponents } from '~/composables/UseReactHook';
import { getPlayerHost } from '~/composables/usePlayerHost';
import {
  readModuleSetting,
  setModuleSetting,
  subscribeModuleSetting,
  waitForModuleSettingsHydration,
} from '~/db/moduleSettings';
import { log } from '~/lib/logger';
import { isCompressorVolumeForced } from '~/modules/audio-compressor/compressorVolume';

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

function isVolumePlayer(value: unknown): value is VolumePlayer {
  const player = asRecord(value);
  return [
    'getHTMLVideoElement',
    'getVolume',
    'setVolume',
    'isMuted',
    'setMuted',
    'addEventListener',
    'removeEventListener',
  ].every((method) => typeof player?.[method] === 'function');
}

export function startRememberVolume(pageDocument: Document = document): () => void {
  const pageWindow = pageDocument.defaultView;
  if (!pageWindow) return (): void => {};

  let remembered = parseVolume(readModuleSetting(volumeSetting));
  let pending: number | null = null;
  let saveTimer = 0;
  let stopped = false;
  let stopPlayers = (): void => {};
  const identities = new WeakMap<object, number>();
  let nextIdentity = 0;
  const identify = (value: object): number => {
    if (!identities.has(value)) identities.set(value, nextIdentity++);
    return identities.get(value)!;
  };

  const flush = (): void => {
    pageWindow.clearTimeout(saveTimer);
    saveTimer = 0;
    if (pending === null) return;
    const volume = pending;
    pending = null;
    void setModuleSetting(volumeSetting, volume).catch((error: unknown) => {
      log.warn('Could not save the remembered volume.', error);
    });
  };
  const remember = (value: unknown): void => {
    const volume = parseVolume(value);
    if (volume === null || volume === remembered) return;
    remembered = volume;
    pending = volume;
    if (saveTimer) return;
    flush();
    saveTimer = pageWindow.setTimeout(flush, 300);
  };
  const stopSetting = subscribeModuleSetting(volumeSetting, (value): void => {
    if (pending === null) remembered = parseVolume(value);
  });

  const watchPlayers = (): (() => void) =>
    watchReactComponents<PlayerProps, { player: VolumePlayer; host: HTMLElement }>({
      document: pageDocument,
      identify: (fiber) => {
        const props = fiber.memoizedProps;
        if (props?.isCarousel !== false || !isVolumePlayer(props.videoPlayer)) return null;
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
        let path = pageDocument.location.pathname;
        let restoring = false;
        let restoreTimer = 0;
        let attempts = 0;
        let stableChecks = 0;
        let setNativeVolume: VolumeControl['setVolume'] | null = null;
        const syncControl = (): void => {
          if (isCompressorVolumeForced(video)) return;
          const muted = player.isMuted();
          if (!setNativeVolume || (muted && !pageWindow.navigator.userActivation?.hasBeenActive)) return;
          const volume = player.getVolume();
          setNativeVolume([Math.round(volume * 100)]);
          if (volume === 0 && player.getVolume() !== 0) player.setVolume(0);
          if (player.isMuted() !== muted) player.setMuted(muted);
        };
        const stopRestore = (): void => {
          pageWindow.clearTimeout(restoreTimer);
          restoreTimer = 0;
          restoring = false;
        };
        const restore = (): void => {
          restoreTimer = 0;
          if (isCompressorVolumeForced(video)) {
            stopRestore();
            return;
          }
          attempts += 1;
          const volume = player.getVolume();
          if (remembered !== null && (parseVolume(volume) === null || Math.abs(volume - remembered) > 0.0001)) {
            stableChecks = 0;
            player.setVolume(remembered);
            syncControl();
          } else stableChecks = video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA ? stableChecks + 1 : 0;

          if (stableChecks >= 3) {
            stopRestore();
            if (remembered === null) remember(player.getVolume());
          } else if (attempts < restoreAttempts) restoreTimer = pageWindow.setTimeout(restore, restoreInterval);
        };
        const restart = (): void => {
          stopRestore();
          path = pageDocument.location.pathname;
          restoring = true;
          attempts = 0;
          stableChecks = 0;
          restore();
        };
        const onVolumeChange = (): void => {
          if (isCompressorVolumeForced(video)) return;
          if (path !== pageDocument.location.pathname) restart();
          if (restoring) stableChecks = 0;
          else remember(player.getVolume());
        };
        const onMuteChange = (): void => {
          if (!player.isMuted()) syncControl();
        };
        player.addEventListener('PlayerVolumeChanged', onVolumeChange);
        player.addEventListener('PlayerMutedChanged', onMuteChange);
        video.addEventListener('loadstart', restart);
        video.addEventListener('loadedmetadata', restart);

        const onVolumeInput = (event: Event): void => {
          const target = event.target;
          if (!(target instanceof Element) || !host.contains(target)) return;
          if (event.type === 'wheel') {
            const { deltaY } = event as WheelEvent;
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
        host.addEventListener('pointerdown', onVolumeInput, true);
        host.addEventListener('keydown', onVolumeInput, true);
        pageDocument.addEventListener('wheel', onVolumeInput, { capture: true, passive: true });

        restart();

        const stopControl = watchReactComponents<VolumeControl, VolumeControl>({
          document: pageDocument,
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
            if (isCompressorVolumeForced(video)) return (): void => {};
            const firstControl = setNativeVolume !== control.setVolume;
            setNativeVolume = control.setVolume;
            if (control.isVolumeSliding) stopRestore();
            if (firstControl && !control.isVolumeSliding) syncControl();
            else if (!restoring && parseVolume(control.volume) === parseVolume(player.getVolume()))
              remember(control.volume);
            return (): void => {};
          },
        });

        return (): void => {
          stopControl();
          stopRestore();
          video.removeEventListener('loadstart', restart);
          video.removeEventListener('loadedmetadata', restart);
          host.removeEventListener('pointerdown', onVolumeInput, true);
          host.removeEventListener('keydown', onVolumeInput, true);
          pageDocument.removeEventListener('wheel', onVolumeInput, true);
          player.removeEventListener('PlayerVolumeChanged', onVolumeChange);
          player.removeEventListener('PlayerMutedChanged', onMuteChange);
        };
      },
    });
  void waitForModuleSettingsHydration().then((): void => {
    if (stopped) return;
    remembered = parseVolume(readModuleSetting(volumeSetting));
    stopPlayers = watchPlayers();
  });
  pageWindow.addEventListener('pagehide', flush);
  return (): void => {
    stopped = true;
    stopPlayers();
    stopSetting();
    pageWindow.removeEventListener('pagehide', flush);
    flush();
  };
}
