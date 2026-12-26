import { watchReactHost } from '~/composables/UseReactHook';
import type { HostWatchOptions, ReactFiber } from '~/composables/UseReactHook';

const hidden = new WeakMap<HTMLElement, { display: string; priority: string; owners: number }>();

export function hideElement(
  matches: (props: Record<string, unknown>, fiber: ReactFiber) => boolean,
  options?: HostWatchOptions,
): () => void {
  return watchReactHost(
    matches,
    (element) => {
      let entry = hidden.get(element);
      if (!entry) {
        entry = {
          display: element.style.getPropertyValue('display'),
          priority: element.style.getPropertyPriority('display'),
          owners: 0,
        };
        hidden.set(element, entry);
        element.style.setProperty('display', 'none', 'important');
      }
      entry.owners += 1;
      return (): void => {
        entry.owners -= 1;
        if (entry.owners) return;
        hidden.delete(element);
        if (
          element.style.getPropertyValue('display') !== 'none' ||
          element.style.getPropertyPriority('display') !== 'important'
        )
          return;
        if (entry.display) element.style.setProperty('display', entry.display, entry.priority);
        else element.style.removeProperty('display');
      };
    },
    options,
  );
}
