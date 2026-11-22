import { getKickRoute } from '~/common/kickRoute';
import { findReactComponent, watchReactHost } from '~/composables/UseReactHook';
import { mountComponent } from '~/modules/mountComponent';
import { StreamStatsButton } from '~/modules/video/stream-stats/components/StreamStatsButton';
import '~/assets/Scss/modules/stream-stats.scss';

export function mountStreamStats(pageDocument: Document = document): () => void {
  return watchReactHost(
    (_props, fiber) => {
      if (fiber.type !== 'button') return false;
      if (getKickRoute(pageDocument.location.pathname, pageDocument.location.search).kind !== 'channel') return false;
      return Boolean(
        findReactComponent<Record<string, unknown>>(
          (child) => child.type === 'svg' && child.memoizedProps?.['data-ds-icon'] === 'Share',
          fiber,
        ),
      );
    },
    (anchor) => {
      if (!(anchor instanceof HTMLButtonElement) || !anchor.parentElement) return (): void => undefined;
      return mountComponent(anchor.parentElement, <StreamStatsButton anchor={anchor} />, anchor, 1).unmount;
    },
    pageDocument,
  );
}
