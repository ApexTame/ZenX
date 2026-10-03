import { asRecord } from '~/common/objects';
import { watchReactComponents } from '~/composables/UseReactHook';
import { getPlayerHost } from '~/composables/usePlayerHost';
import { mountComponent } from '~/modules/mountComponent';
import { VolumePopup } from '~/modules/volume-on-mouse-wheel/components/VolumePopup';
import type { VolumePlayer } from '~/modules/volume-on-mouse-wheel/useWheelVolume';

interface PlayerProps {
  videoPlayer?: unknown;
  isCarousel?: boolean;
}

function isVolumePlayer(value: unknown): value is VolumePlayer {
  const player = asRecord(value);
  return ['getHTMLVideoElement', 'getVolume', 'isMuted', 'setVolume', 'setMuted'].every(
    (method) => typeof player?.[method] === 'function',
  );
}

export function startVolumeOnMouseWheel(pageDocument: Document = document): () => void {
  const identities = new WeakMap<object, number>();
  let nextIdentity = 0;
  const identify = (value: object): number => {
    let identity = identities.get(value);
    if (identity === undefined) {
      identity = nextIdentity++;
      identities.set(value, identity);
    }
    return identity;
  };

  return watchReactComponents<PlayerProps, { host: HTMLElement; player: VolumePlayer }>({
    document: pageDocument,
    identify: (fiber) => {
      const props = fiber.memoizedProps;
      if (typeof props?.isCarousel !== 'boolean' || !isVolumePlayer(props.videoPlayer)) return null;
      const player = props.videoPlayer;
      const video = player.getHTMLVideoElement();
      if (!(video instanceof HTMLVideoElement) || !video.isConnected) return null;
      const host = getPlayerHost(video);
      if (!host) return null;
      return {
        key: `${pageDocument.location.pathname}:${identify(player)}:${identify(video)}:${identify(host)}`,
        data: { host, player },
      };
    },
    hook: (_fiber, { host, player }) => mountComponent(host, <VolumePopup host={host} player={player} />).unmount,
  });
}
