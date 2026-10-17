import { asRecord } from '~/common/objects';
import { getReactRoot, visitReactFibers, watchReactComponents } from '~/composables/UseReactHook';
import { getAdBlockerChannel, normalizeAdBlockerChannel } from './adBlockerState';

interface BannerOptions {
  enabled: (channel?: string) => boolean;
  onBlocked: (channel: string) => void;
  document?: Document;
}

interface AdBoundary {
  props: { children?: unknown };
  render: () => unknown;
  forceUpdate: () => void;
}

interface BannerTag {
  pubads?: () => {
    getSlots: () => { getSlotElementId: () => string; getResponseInformation: () => unknown }[];
  };
}

function findAdSlot(children: unknown): Record<string, unknown> | null {
  if (Array.isArray(children)) {
    for (const child of children) {
      const slot = findAdSlot(child);
      if (slot) return slot;
    }
    return null;
  }
  const props = asRecord(asRecord(children)?.props);
  return typeof props?.adUnitPath === 'string' && typeof props.slotId === 'string' ? props : null;
}

export function startBannerAds(options: BannerOptions): { refresh: () => void; dispose: () => void } {
  const pageDocument = options.document ?? document;
  const states = new WeakMap<AdBoundary, { blocked: boolean; channel: string }>();
  const renderers = new Map<AdBoundary, { original: AdBoundary['render']; wrapped: AdBoundary['render'] }>();
  let active = true;
  const hasAd = (slotId: string): boolean => {
    try {
      const tag = (pageDocument.defaultView as (Window & { googletag?: BannerTag }) | null)?.googletag;
      return !!tag
        ?.pubads?.()
        .getSlots()
        .find((slot) => slot.getSlotElementId() === slotId)
        ?.getResponseInformation();
    } catch {
      return false;
    }
  };
  const channelFor = (slot: Record<string, unknown>): string => {
    const targeting = asRecord(slot.targeting);
    const name = targeting?.creator_name;
    const creator = Array.isArray(name) ? name[0] : name;
    const suffix = typeof slot.slotId === 'string' ? slot.slotId.split('channel-masthead--')[1] : undefined;
    return (
      (typeof creator === 'string' && normalizeAdBlockerChannel(creator)) ||
      (suffix && normalizeAdBlockerChannel(suffix)) ||
      getAdBlockerChannel(pageDocument.defaultView ?? window)
    );
  };
  const stopWatching = watchReactComponents<Record<string, unknown>, AdBoundary>({
    document: pageDocument,
    identify: (fiber) => {
      const instance = asRecord(fiber.stateNode);
      const slot = findAdSlot(fiber.memoizedProps?.children);
      if (
        typeof fiber.type !== 'function' ||
        typeof instance?.render !== 'function' ||
        typeof instance.forceUpdate !== 'function' ||
        !slot
      )
        return null;
      const channel = channelFor(slot);
      return {
        key: `${channel}:${options.enabled(channel)}`,
        data: instance as unknown as AdBoundary,
      };
    },
    hook: (_fiber, boundary) => {
      const prototype = Object.getPrototypeOf(boundary) as AdBoundary;
      if (!renderers.has(prototype)) {
        const original = prototype.render;
        const wrapped = function (this: AdBoundary): unknown {
          const slot = findAdSlot(this.props.children);
          const channel = slot ? channelFor(slot) : '';
          const blocked = active && !!slot && options.enabled(channel);
          const previous = states.get(this);
          if (blocked && (!previous?.blocked || previous.channel !== channel) && hasAd(slot.slotId as string)) {
            queueMicrotask(() => {
              if (active) options.onBlocked(channel);
            });
          }
          states.set(this, { blocked, channel });
          return blocked ? null : original.call(this);
        };
        prototype.render = wrapped;
        renderers.set(prototype, { original, wrapped });
      }
      boundary.forceUpdate();
      return (): void => undefined;
    },
  });
  const refresh = (): void => {
    // Include boundaries remounted through our prototype before the next watcher scan.
    const root = getReactRoot(pageDocument);
    if (root)
      visitReactFibers(root, (fiber) => {
        const boundary = fiber.stateNode as AdBoundary | null;
        if (
          boundary &&
          renderers.has(Object.getPrototypeOf(boundary) as AdBoundary) &&
          findAdSlot(asRecord(fiber.memoizedProps)?.children)
        )
          boundary.forceUpdate();
      });
  };
  return {
    refresh: (): void => {
      if (active) refresh();
    },
    dispose: (): void => {
      if (!active) return;
      active = false;
      stopWatching();
      for (const [prototype, { original, wrapped }] of renderers) {
        if (prototype.render === wrapped) prototype.render = original;
      }
      refresh();
      renderers.clear();
    },
  };
}
