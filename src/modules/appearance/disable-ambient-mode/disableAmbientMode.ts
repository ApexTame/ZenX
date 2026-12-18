import { patchReactRenderer, watchReactHost } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import { toggleRootAppearance } from '~/store/rootAppearance';

export const DisableAmbientClassName = 'zenx-disable-ambient';

interface AmbientBleedProps {
  video?: HTMLVideoElement | null;
  isFrozen?: boolean;
}

function findAmbientBleedFiber(fiber: ReactFiber): ReactFiber<AmbientBleedProps> | null {
  let current = fiber.return;
  for (let depth = 0; current && depth < 4; depth += 1) {
    const props = current.memoizedProps as Record<string, unknown> | null;
    if (typeof current.type === 'function' && props && 'video' in props && 'isFrozen' in props) {
      return current as ReactFiber<AmbientBleedProps>;
    }
    current = current.return;
  }
  return null;
}

export function startDisableAmbientMode(): () => void {
  const root = document.documentElement;
  const observer = new MutationObserver(() => {
    if (!root.classList.contains(DisableAmbientClassName)) {
      root.classList.add(DisableAmbientClassName);
      observer.takeRecords();
    }
    if (root.getAttribute('data-page-background-state') === 'shown') {
      root.setAttribute('data-page-background-state', 'hidden');
      observer.takeRecords();
    }
  });

  toggleRootAppearance(DisableAmbientClassName, true);
  if (root.getAttribute('data-page-background-state') === 'shown') {
    root.setAttribute('data-page-background-state', 'hidden');
  }
  observer.observe(root, { attributes: true, attributeFilter: ['data-page-background-state', 'class'] });

  const stopAmbientHosts = watchReactHost(
    (props) => 'data-page-background' in props,
    (_element, fiber) => {
      const ambientFiber = findAmbientBleedFiber(fiber);
      if (!ambientFiber) return (): void => undefined;
      return patchReactRenderer<AmbientBleedProps>(
        ambientFiber,
        (original) =>
          function (props) {
            return original.call(this, { ...props, video: null, isFrozen: true });
          },
      );
    },
    { tag: 'div' },
  );

  return (): void => {
    stopAmbientHosts();
    observer.disconnect();
    toggleRootAppearance(DisableAmbientClassName, false);
    if (document.querySelector('[data-page-background]')) {
      root.setAttribute('data-page-background-state', 'shown');
    }
  };
}
