import { watchReactComponents } from '~/composables/UseReactHook';
import { createObjectId, getPlayerHost, hasMethods } from '~/composables/usePlayerHost';
import { mountComponent } from '~/modules/mountComponent';
import { VolumePopup } from '~/modules/video/volume-on-mouse-wheel/components/VolumePopup';
import type { VolumePlayer } from '~/modules/video/volume-on-mouse-wheel/useWheelVolume';

interface PlayerProps {
  videoPlayer?: unknown;
  isCarousel?: boolean;
}

const volumePlayerMethods = ['getHTMLVideoElement', 'getVolume', 'isMuted', 'setVolume', 'setMuted'] as const;

export function startVolumeOnMouseWheel(pageDocument: Document = document): () => void {
  const identify = createObjectId();

  return watchReactComponents<PlayerProps, { host: HTMLElement; player: VolumePlayer }>({
    document: pageDocument,
    prop: 'videoPlayer',
    identify: (fiber) => {
      const props = fiber.memoizedProps;
      if (typeof props?.isCarousel !== 'boolean' || !hasMethods<VolumePlayer>(props.videoPlayer, volumePlayerMethods))
        return null;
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
