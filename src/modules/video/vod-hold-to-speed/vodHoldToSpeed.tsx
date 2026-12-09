import { getKickRoute } from '~/common/kickRoute';
import { getPlayerHost } from '~/composables/usePlayerHost';
import { watchReactHost } from '~/composables/UseReactHook';
import { mountComponent } from '~/modules/mountComponent';
import { VodHoldSpeedIndicator } from '~/modules/video/vod-hold-to-speed/components/VodHoldSpeedIndicator';
import '~/assets/Scss/modules/vod-hold-to-speed.scss';

export function startVodHoldToSpeed(pageDocument: Document = document): () => void {
  return watchReactHost(
    (props, fiber) =>
      fiber.type === 'video' &&
      props.id === 'video-player' &&
      getKickRoute(pageDocument.location.pathname, pageDocument.location.search).kind === 'vod',
    (element) => {
      if (!(element instanceof HTMLVideoElement)) return (): void => undefined;
      const player = getPlayerHost(element);
      return player
        ? mountComponent(player, <VodHoldSpeedIndicator player={player} video={element} />).unmount
        : (): void => undefined;
    },
    {
      document: pageDocument,
      id: 'video-player',
      enabled: () => getKickRoute(pageDocument.location.pathname, pageDocument.location.search).kind === 'vod',
    },
  );
}
