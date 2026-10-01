import { watchReactHost } from '~/composables/UseReactHook';
import { getPlayerHost } from '~/composables/usePlayerHost';
import { mountComponent } from '~/modules/mountComponent';
import { VolumePopup } from '~/modules/volume-on-mouse-wheel/VolumePopup';

export function startVolumeOnMouseWheel(pageDocument: Document = document): () => void {
  return watchReactHost(
    (props, fiber) => fiber.type === 'video' && props.id === 'video-player',
    (host) => {
      if (!(host instanceof HTMLVideoElement)) return (): void => undefined;
      const player = getPlayerHost(host);
      if (!player) return (): void => undefined;
      const component = mountComponent(player, <VolumePopup player={player} video={host} />);
      return component.unmount;
    },
    pageDocument,
  );
}
