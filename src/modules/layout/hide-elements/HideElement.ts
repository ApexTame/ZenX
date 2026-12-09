import { watchReactHost } from '~/composables/UseReactHook';
import type { HostWatchOptions, ReactFiber } from '~/composables/UseReactHook';

export function hideElement(
  matches: (props: Record<string, unknown>, fiber: ReactFiber) => boolean,
  options?: HostWatchOptions,
): () => void {
  return watchReactHost(
    matches,
    (element) => {
      const display = element.style.getPropertyValue('display');
      const priority = element.style.getPropertyPriority('display');
      element.style.setProperty('display', 'none', 'important');
      return (): void => {
        if (
          element.style.getPropertyValue('display') !== 'none' ||
          element.style.getPropertyPriority('display') !== 'important'
        )
          return;
        if (display) element.style.setProperty('display', display, priority);
        else element.style.removeProperty('display');
      };
    },
    options,
  );
}
