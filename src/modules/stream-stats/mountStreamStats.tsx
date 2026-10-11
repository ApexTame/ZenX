import { getKickRoute } from '~/common/kickRoute';
import { findFiberParent, findReactComponent, watchReactComponents } from '~/composables/UseReactHook';
import { mountComponent } from '~/modules/mountComponent';
import { StreamStatsButton } from '~/modules/stream-stats/components/StreamStatsButton';
import '~/assets/Scss/modules/stream-stats.scss';

export function mountStreamStats(): () => void {
  return watchReactComponents<Record<string, unknown>, HTMLButtonElement>({
    identify: (fiber) => {
      if (fiber.type !== 'svg' || fiber.memoizedProps?.['data-ds-icon'] !== 'Share') return null;
      if (getKickRoute(location.pathname).kind !== 'channel') return null;
      const buttonFiber = findFiberParent(fiber.return, (parent) => parent.type === 'button');
      const group = findFiberParent(buttonFiber?.return ?? null, (parent) => parent.type === 'div', 60);
      if (
        !group ||
        !findReactComponent<Record<string, unknown>>(
          (child) => child.memoizedProps?.['data-testid'] === 'viewer-count',
          group,
        )
      )
        return null;
      const button = buttonFiber?.stateNode;
      return button instanceof HTMLButtonElement ? { key: location.pathname, data: button } : null;
    },
    hook: (_fiber, anchor) => {
      if (!anchor.parentElement) return (): void => undefined;
      return mountComponent(anchor.parentElement, <StreamStatsButton anchor={anchor} />, anchor).unmount;
    },
  });
}
