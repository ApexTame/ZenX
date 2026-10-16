import { asRecord } from '~/common/objects';
import { patchReactRenderer, watchReactComponents } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';

interface AdBoundary {
  props: { children?: unknown };
  render: () => unknown;
  forceUpdate: () => void;
}

function containsAdSlot(children: unknown): boolean {
  if (Array.isArray(children)) return children.some(containsAdSlot);
  const props = asRecord(asRecord(children)?.props);
  return typeof props?.adUnitPath === 'string' && typeof props.slotId === 'string';
}

function resetAdPlayer(fiber: ReactFiber): void {
  let reset: (() => void) | undefined;
  for (let hook = fiber.memoizedState; hook; hook = hook.next) {
    const value = asRecord(Array.isArray(hook.memoizedState) ? hook.memoizedState[0] : hook.memoizedState);
    const manager = asRecord(value?.current);
    if (
      manager &&
      typeof manager.destroy === 'function' &&
      typeof manager.getRemainingTime === 'function' &&
      typeof manager.setVolume === 'function'
    ) {
      try {
        manager.destroy();
      } catch {
        // Kick may already be tearing down this ad manager.
      } finally {
        value!.current = null;
      }
    }
    if (
      typeof value?.reset === 'function' &&
      typeof value.attach === 'function' &&
      typeof value.toggleMute === 'function'
    )
      reset = value.reset as () => void;
  }
  // Use Kick's own control reset to render the disabled player immediately.
  reset?.();
}

export function blockNativeAds(pageDocument: Document = document): () => void {
  let active = true;
  const boundaries = new Set<AdBoundary>();
  const renderers = new Map<AdBoundary, { original: AdBoundary['render']; blocked: AdBoundary['render'] }>();
  const stopWatching = watchReactComponents<Record<string, unknown>, 'banner' | 'postroll'>({
    document: pageDocument,
    identify: (fiber) => {
      if (typeof fiber.type !== 'function' || !fiber.memoizedProps) return null;
      const props = fiber.memoizedProps;
      const boundary = asRecord(fiber.stateNode);
      if (
        typeof boundary?.render === 'function' &&
        typeof boundary.forceUpdate === 'function' &&
        containsAdSlot(props.children)
      )
        return { key: 'banner', data: 'banner' };
      if (
        typeof props.enabled === 'boolean' &&
        asRecord(props.config)?.position === 'postroll' &&
        typeof props.contentVolume === 'number' &&
        asRecord(props.controlLabels)
      )
        return { key: 'postroll', data: 'postroll' };
      return null;
    },
    hook: (fiber, kind) => {
      if (kind === 'banner') {
        const boundary = fiber.stateNode as AdBoundary;
        const prototype = Object.getPrototypeOf(boundary) as AdBoundary;
        if (!renderers.has(prototype)) {
          const original = prototype.render;
          const blocked = function (this: AdBoundary): unknown {
            return active && containsAdSlot(this.props.children) ? null : original.call(this);
          };
          prototype.render = blocked;
          renderers.set(prototype, { original, blocked });
        }
        boundaries.add(boundary);
        boundary.forceUpdate();
        return (): void => {
          boundaries.delete(boundary);
        };
      }
      const restore = patchReactRenderer(fiber, (original) => {
        return function (props): unknown {
          return original.call(this, active ? { ...props, enabled: false } : props);
        };
      });
      resetAdPlayer(fiber);
      return (): void => {
        restore();
        if (!active) resetAdPlayer(fiber);
      };
    },
  });
  return (): void => {
    active = false;
    const mounted = [...boundaries];
    stopWatching();
    for (const [prototype, { original, blocked }] of renderers) {
      if (prototype.render === blocked) prototype.render = original;
    }
    renderers.clear();
    mounted.forEach((boundary) => boundary.forceUpdate());
  };
}
