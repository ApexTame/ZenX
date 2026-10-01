import { asRecord } from '~/common/objects';
import { findFiberParent, watchReactComponents } from '~/composables/UseReactHook';
import { getPlayerHost } from '~/composables/usePlayerHost';
import { readModuleSetting, setModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import { log } from '~/lib/logger';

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

  const stopPlayers = watchReactComponents<PlayerProps, { player: VolumePlayer; host: HTMLElement }>({
    document: pageDocument,
    identify: (fiber) => {
      const props = fiber.memoizedProps;
      if (props?.isCarousel !== false || !isVolumePlayer(props.videoPlayer)) return null;
      const player = props.videoPlayer;
      const video = player.getHTMLVideoElement();
      if (!(video instanceof HTMLVideoElement) || !video.isConnected) return null;
      const host = getPlayerHost(video);
      if (!host) return null;
      return { key: `${identify(player)}:${identify(video)}:${identify(host)}`, data: { player, host } };
    },
    hook: (_fiber, { player, host }) => {
      if (remembered !== null) player.setVolume(remembered);
      else remember(player.getVolume());

      let setNativeVolume: VolumeControl['setVolume'] | null = null;
      const syncControl = (): void => {
        const muted = player.isMuted();
        if (!setNativeVolume || (muted && !pageWindow.navigator.userActivation?.hasBeenActive)) return;
        const volume = player.getVolume();
        setNativeVolume([Math.round(volume * 100)]);
        if (volume === 0 && player.getVolume() !== 0) player.setVolume(0);
        if (player.isMuted() !== muted) player.setMuted(muted);
      };
      const onVolumeChange = (): void => remember(player.getVolume());
      const onMuteChange = (): void => {
        if (!player.isMuted()) syncControl();
      };
      player.addEventListener('PlayerVolumeChanged', onVolumeChange);
      player.addEventListener('PlayerMutedChanged', onMuteChange);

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
          return { key: `${identify(props.setVolume)}:${props.volume}`, data: props };
        },
        hook: (_controlFiber, control) => {
          const firstControl = setNativeVolume !== control.setVolume;
          setNativeVolume = control.setVolume;
          if (firstControl) syncControl();
          else if (parseVolume(control.volume) === parseVolume(player.getVolume())) remember(control.volume);
          return (): void => {};
        },
      });

      return (): void => {
        stopControl();
        player.removeEventListener('PlayerVolumeChanged', onVolumeChange);
        player.removeEventListener('PlayerMutedChanged', onMuteChange);
      };
    },
  });
  pageWindow.addEventListener('pagehide', flush);
  return (): void => {
    stopPlayers();
    stopSetting();
    pageWindow.removeEventListener('pagehide', flush);
    flush();
  };
}
