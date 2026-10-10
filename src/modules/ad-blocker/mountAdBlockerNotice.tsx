import { getKickRoute } from '~/common/kickRoute';
import { watchReactHost } from '~/composables/UseReactHook';
import { mountComponent } from '~/modules/mountComponent';
import type { AdBlockerController } from '~/modules/ad-blocker/adBlockerPlayback';
import { AdBlockerNotice } from '~/modules/ad-blocker/components/AdBlockerNotice';
import '~/assets/Scss/modules/ad-blocker.scss';

export function mountAdBlockerNotice(controller: AdBlockerController): () => void {
  return watchReactHost(
    (props, fiber) => fiber.type === 'video' && props.id === 'video-player',
    (host) => {
      if (!(host instanceof HTMLVideoElement)) return (): void => undefined;
      const route = getKickRoute(host.ownerDocument.location.pathname, host.ownerDocument.location.search);
      return mountComponent(null, <AdBlockerNotice controller={controller} channel={route.channelSlug} video={host} />)
        .unmount;
    },
  );
}
