import { asRecord } from '~/common/objects';
import { getKickRoute } from '~/common/kickRoute';
import { patchReactRenderer, watchReactComponents } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import { getAdBlockerChannel, normalizeAdBlockerChannel } from './adBlockerState';
import type { AdBlockerPolicy, AdBlockKind } from './adBlockerState';

interface BannerBoundary {
  props: { children?: unknown };
  render: () => unknown;
  forceUpdate: () => void;
}

type NativePlacement =
  | { kind: 'banners'; channel: string; boundary: BannerBoundary }
  | { kind: 'live' | 'vod' | 'endStream'; channel: string };

function findBanner(value: unknown, depth = 0): Record<string, unknown> | null {
  if (depth > 8) return null;
  if (Array.isArray(value)) {
    for (const child of value) {
      const slot = findBanner(child, depth + 1);
      if (slot) return slot;
    }
    return null;
  }
  const props = asRecord(asRecord(value)?.props);
  if (!props) return null;
  if (typeof props.adUnitPath === 'string' && typeof props.slotId === 'string') return props;
  return null;
}

function placementChannel(config: Record<string, unknown>, page: Window): string {
  const targeting = asRecord(config.targeting);
  const creator = targeting?.creator_name ?? targeting?.username;
  const name = Array.isArray(creator) ? creator[0] : creator;
  const params = typeof config.serverCustParams === 'string' ? new URLSearchParams(config.serverCustParams) : null;
  const channel = typeof name === 'string' ? normalizeAdBlockerChannel(name) : null;
  if (channel) return channel;
  const serverChannel = normalizeAdBlockerChannel(params?.get('creator_name') ?? '');
  if (serverChannel) return serverChannel;
  if (typeof config.pageUrl === 'string') {
    try {
      const url = new URL(config.pageUrl);
      if (url.hostname === 'kick.com') return getKickRoute(url.pathname, url.search).channelSlug.toLowerCase();
    } catch {
      /* Fall back to the matching page when no placement identity is provided. */
    }
  }
  const suffix = typeof config.slotId === 'string' ? config.slotId.split('channel-masthead--')[1] : '';
  return normalizeAdBlockerChannel(suffix ?? '') ?? getAdBlockerChannel(page);
}

// The native ad view owns its SDK and UI state; the content IVS player is never reset.
function releaseAd(fiber: ReactFiber, destroy: boolean): boolean {
  let reset: (() => void) | undefined;
  let blocked = false;
  for (let hook = fiber.memoizedState; hook; hook = hook.next) {
    const state = asRecord(Array.isArray(hook.memoizedState) ? hook.memoizedState[0] : hook.memoizedState);
    const manager = asRecord(state?.current);
    if (
      destroy &&
      manager &&
      typeof manager.destroy === 'function' &&
      typeof manager.getRemainingTime === 'function' &&
      typeof manager.setVolume === 'function'
    ) {
      try {
        const remaining: unknown = manager.getRemainingTime();
        const playing = typeof remaining === 'number' && Number.isFinite(remaining) && remaining > 0;
        manager.destroy();
        state!.current = null;
        blocked ||= playing;
      } catch {
        /* A disposed SDK must not prevent the other hooks from being released. */
      }
    }
    if (
      typeof state?.reset === 'function' &&
      typeof state.attach === 'function' &&
      typeof state.toggleMute === 'function'
    )
      reset = state.reset as () => void;
  }
  try {
    reset?.();
  } catch {
    // A detached ad view must not prevent renderer restoration or other host cleanup.
  }
  return blocked;
}

export function startNativeAdBlocker(
  page: Window,
  policy: (channel: string) => AdBlockerPolicy,
  onBlocked: (kind: AdBlockKind, channel: string) => void,
): { dispose: () => void } {
  let active = true;
  const bannerHasAd = (slot: Record<string, unknown>): boolean => {
    const tag = asRecord(Reflect.get(page, 'googletag'));
    try {
      if (typeof tag?.pubads !== 'function') return false;
      const ads = asRecord(tag.pubads());
      if (typeof ads?.getSlots !== 'function') return false;
      const slots: unknown = ads.getSlots();
      return (
        Array.isArray(slots) &&
        slots.some((value: unknown) => {
          const item = asRecord(value);
          return (
            typeof item?.getSlotElementId === 'function' &&
            item.getSlotElementId() === slot.slotId &&
            typeof item.getResponseInformation === 'function' &&
            !!item.getResponseInformation()
          );
        })
      );
    } catch {
      return false;
    }
  };

  const stop = watchReactComponents<Record<string, unknown>, NativePlacement>({
    document: page.document,
    identify: (fiber) => {
      if (typeof fiber.type !== 'function' || !fiber.memoizedProps) return null;
      const props = fiber.memoizedProps;
      const config = asRecord(props.config);
      if (
        typeof props.enabled === 'boolean' &&
        typeof props.contentVolume === 'number' &&
        asRecord(props.controlLabels) &&
        config
      ) {
        const position = config.position;
        const kind =
          position === 'postroll'
            ? 'endStream'
            : position === 'preroll' && (config.contentType === 'live' || config.contentType === 'vod')
              ? config.contentType
              : null;
        if (!kind) return null;
        const channel = placementChannel(config, page);
        if (!policy(channel)[kind]) return null;
        return { key: `${kind}:${channel}`, data: { kind, channel } };
      }
      const slot = findBanner(props.children);
      const instance = asRecord(fiber.stateNode);
      if (!slot || typeof instance?.render !== 'function' || typeof instance.forceUpdate !== 'function') return null;
      const channel = placementChannel(slot, page);
      if (!policy(channel).banners) return null;
      return {
        key: `banner:${channel}`,
        data: { kind: 'banners', channel, boundary: instance as unknown as BannerBoundary },
      };
    },
    hook: (fiber, placement) => {
      if (placement.kind === 'banners') {
        const boundary = placement.boundary;
        const original = boundary.render;
        const own = Object.hasOwn(boundary, 'render');
        let counted = false;
        const wrapped = (): unknown => {
          const slot = findBanner(boundary.props.children);
          const channel = slot ? placementChannel(slot, page) : placement.channel;
          if (!active || !slot || !policy(channel).banners) return original.call(boundary);
          if (!counted && bannerHasAd(slot)) {
            counted = true;
            queueMicrotask(() => {
              if (active) onBlocked('banners', channel);
            });
          }
          return null;
        };
        boundary.render = wrapped;
        boundary.forceUpdate();
        return (): void => {
          if (boundary.render === wrapped) {
            if (own) boundary.render = original;
            else Reflect.deleteProperty(boundary, 'render');
            boundary.forceUpdate();
          }
        };
      }

      let controlled = false;
      const restore = patchReactRenderer(
        fiber,
        (original) =>
          function (props): unknown {
            const config = asRecord(props.config);
            const channel = config ? placementChannel(config, page) : placement.channel;
            const blocked = active && policy(channel)[placement.kind] && props.enabled === true;
            controlled ||= blocked;
            // Keep hook order and native SDK cleanup intact on enable/disable and SPA reuse.
            return original.call(this, blocked ? { ...props, enabled: false } : props);
          },
      );
      if (policy(placement.channel)[placement.kind]) {
        controlled = true;
        if (releaseAd(fiber, true)) onBlocked(placement.kind, placement.channel);
      }
      return (): void => {
        restore();
        if (controlled) releaseAd(fiber, false);
      };
    },
  });
  return {
    dispose: () => {
      active = false;
      stop();
    },
  };
}
