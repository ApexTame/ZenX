import { getKickRoute } from '~/common/kickRoute';
import { createObjectId, getPlayerHost } from '~/composables/usePlayerHost';
import { watchReactComponents } from '~/composables/UseReactHook';
import { mountComponent } from '~/modules/mountComponent';
import { VodHoldSpeedIndicator } from '~/modules/video/vod-hold-to-speed/components/VodHoldSpeedIndicator';
import '~/assets/Scss/modules/vod-hold-to-speed.scss';

export function startVodHoldToSpeed(pageDocument: Document = document): () => void {
  const identify = createObjectId();
  return watchReactComponents<Record<string, unknown>, { video: HTMLVideoElement; player: HTMLElement }>({
    document: pageDocument,
    filter: 'host',
    hostId: 'video-player',
    enabled: () => getKickRoute(pageDocument.location.pathname, pageDocument.location.search).kind === 'vod',
    identify: (fiber) => {
      const video = fiber.stateNode;
      if (fiber.type !== 'video' || !(video instanceof HTMLVideoElement) || !video.isConnected) return null;
      const player = getPlayerHost(video);
      if (!player?.isConnected) return null;
      return {
        key: `${pageDocument.location.pathname}:${identify(video)}:${identify(player)}`,
        data: { video, player },
      };
    },
    hook: (_fiber, { player, video }) =>
      mountComponent(player, <VodHoldSpeedIndicator player={player} video={video} />).unmount,
  });
}
