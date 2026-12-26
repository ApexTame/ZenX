import { getKickRoute } from '~/common/kickRoute';
import { asRecord } from '~/common/objects';
import { patchReactRenderer, watchReactComponents } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import { getCurrentChannelSlug, normalizeChannelSlug } from '../core/preferences';
import type { AdBlockerPolicy, AdBlockKind } from '../core/types';

interface BannerErrorBoundary {
  props: { children?: unknown };
  render: () => unknown;
  forceUpdate: () => void;
}

type NativeAdPlacement =
  | { kind: 'banners'; channel: string; boundary: BannerErrorBoundary }
  | { kind: 'live' | 'vod' | 'endStream'; channel: string };

const MaxBannerTreeDepth = 8;

function findBannerSlotProps(node: unknown, depth = 0): Record<string, unknown> | null {
  if (depth > MaxBannerTreeDepth) return null;

  if (Array.isArray(node)) {
    for (const child of node) {
      const slot = findBannerSlotProps(child, depth + 1);
      if (slot) return slot;
    }
    return null;
  }

  const props = asRecord(asRecord(node)?.props);
  if (props && typeof props.adUnitPath === 'string' && typeof props.slotId === 'string') {
    return props;
  }

  return null;
}

function resolvePlacementChannel(config: Record<string, unknown>, page: Window): string {
  const targeting = asRecord(config.targeting);
  const rawCreator = targeting?.creator_name ?? targeting?.username;
  const creator = Array.isArray(rawCreator) ? rawCreator[0] : rawCreator;
  const targetedChannel = typeof creator === 'string' ? normalizeChannelSlug(creator) : null;
  if (targetedChannel) return targetedChannel;

  if (typeof config.serverCustParams === 'string') {
    const serverCreator = new URLSearchParams(config.serverCustParams).get('creator_name') ?? '';
    const serverChannel = normalizeChannelSlug(serverCreator);
    if (serverChannel) return serverChannel;
  }

  if (typeof config.pageUrl === 'string') {
    try {
      const url = new URL(config.pageUrl);
      if (url.hostname === 'kick.com') {
        const channel = getKickRoute(url.pathname, url.search).channelSlug;
        if (channel) return channel.toLowerCase();
      }
    } catch {
      // Fall back to slot metadata or current route when pageUrl is absent or malformed.
    }
  }

  const mastheadSuffix = typeof config.slotId === 'string' ? config.slotId.split('channel-masthead--')[1] : '';
  return normalizeChannelSlug(mastheadSuffix ?? '') ?? getCurrentChannelSlug(page);
}

function classifyAdPlayerKind(config: Record<string, unknown>): 'live' | 'vod' | 'endStream' | null {
  if (config.position === 'postroll') return 'endStream';
  if (config.position === 'preroll' && (config.contentType === 'live' || config.contentType === 'vod')) {
    return config.contentType;
  }
  return null;
}

function hasFilledGptBanner(page: Window, slot: Record<string, unknown>): boolean {
  const googletag = asRecord(Reflect.get(page, 'googletag'));
  if (typeof googletag?.pubads !== 'function') return false;

  try {
    const pubads = asRecord(googletag.pubads());
    if (typeof pubads?.getSlots !== 'function') return false;
    const slots: unknown = pubads.getSlots();
    if (!Array.isArray(slots)) return false;

    return slots.some((entry: unknown) => {
      const item = asRecord(entry);
      return (
        typeof item?.getSlotElementId === 'function' &&
        item.getSlotElementId() === slot.slotId &&
        typeof item.getResponseInformation === 'function' &&
        Boolean(item.getResponseInformation())
      );
    });
  } catch {
    return false;
  }
}

// Release Kick's native ad view SDK state without ever touching the content IVS player.
function teardownNativeAdPlayer(fiber: ReactFiber, destroyManager: boolean): boolean {
  let resetView: (() => void) | undefined;
  let stoppedActiveAd = false;

  for (let hook = fiber.memoizedState; hook; hook = hook.next) {
    const state = asRecord(Array.isArray(hook.memoizedState) ? hook.memoizedState[0] : hook.memoizedState);
    const manager = asRecord(state?.current);

    if (
      destroyManager &&
      manager &&
      typeof manager.destroy === 'function' &&
      typeof manager.getRemainingTime === 'function' &&
      typeof manager.setVolume === 'function'
    ) {
      try {
        const remaining: unknown = manager.getRemainingTime();
        const isPlaying = typeof remaining === 'number' && Number.isFinite(remaining) && remaining > 0;
        manager.destroy();
        state!.current = null;
        stoppedActiveAd ||= isPlaying;
      } catch {
        // Ignore already-disposed SDK instances so remaining hooks still clean up.
      }
    }

    if (
      typeof state?.reset === 'function' &&
      typeof state.attach === 'function' &&
      typeof state.toggleMute === 'function'
    ) {
      resetView = state.reset as () => void;
    }
  }

  try {
    resetView?.();
  } catch {
    // Detached ad views must not prevent renderer restoration or sibling host cleanup.
  }

  return stoppedActiveAd;
}

export function startNativeAdBlocker(
  page: Window,
  policy: (channel: string) => AdBlockerPolicy,
  onBlocked: (kind: AdBlockKind, channel: string) => void,
): { dispose: () => void } {
  let active = true;

  // 1. Kick native ad player component (pre-roll / post-roll).
  const stopPlayers = watchReactComponents<
    Record<string, unknown>,
    Extract<NativeAdPlacement, { kind: 'live' | 'vod' | 'endStream' }>
  >({
    document: page.document,
    prop: 'config',
    identify: (fiber) => {
      if (typeof fiber.type !== 'function' || !fiber.memoizedProps) return null;
      const props = fiber.memoizedProps;
      if (
        !props.config ||
        typeof props.enabled !== 'boolean' ||
        typeof props.contentVolume !== 'number' ||
        !asRecord(props.controlLabels)
      ) {
        return null;
      }
      const config = asRecord(props.config);
      const kind = config && classifyAdPlayerKind(config);
      if (!kind) return null;
      const channel = resolvePlacementChannel(config, page);
      if (!policy(channel)[kind]) return null;
      return { key: `${kind}:${channel}`, data: { kind, channel } };
    },
    hook: (fiber, placement) => {
      let suppressed = false;
      const restoreRenderer = patchReactRenderer(
        fiber,
        (original) =>
          function patchedAdPlayer(props): unknown {
            const config = asRecord(props.config);
            if (!config) return original.call(this, props);
            const kind = classifyAdPlayerKind(config);
            const shouldBlock =
              active && props.enabled === true && kind !== null && policy(resolvePlacementChannel(config, page))[kind];
            suppressed ||= shouldBlock;
            // Preserve hook order and Kick's native SDK cleanup across toggle changes and SPA reuse.
            return original.call(this, shouldBlock ? { ...props, enabled: false } : props);
          },
      );

      if (policy(placement.channel)[placement.kind]) {
        suppressed = true;
        if (teardownNativeAdPlayer(fiber, true)) {
          onBlocked(placement.kind, placement.channel);
        }
      }

      return (): void => {
        restoreRenderer();
        if (suppressed) teardownNativeAdPlayer(fiber, false);
      };
    },
  });

  // 2. GPT banner slot wrapped by a class error boundary.
  const stopBanners = watchReactComponents<Record<string, unknown>, Extract<NativeAdPlacement, { kind: 'banners' }>>({
    document: page.document,
    filter: 'class',
    identify: (fiber) => {
      if (!fiber.memoizedProps || !fiber.stateNode || typeof fiber.stateNode !== 'object') return null;
      const instance = asRecord(fiber.stateNode);
      if (typeof instance?.render !== 'function' || typeof instance.forceUpdate !== 'function') {
        return null;
      }
      const bannerSlot = findBannerSlotProps(fiber.memoizedProps.children);
      if (!bannerSlot) return null;

      const channel = resolvePlacementChannel(bannerSlot, page);
      if (!policy(channel).banners) return null;

      return {
        key: `banner:${channel}`,
        data: { kind: 'banners', channel, boundary: instance as unknown as BannerErrorBoundary },
      };
    },
    hook: (_fiber, placement) => {
      const { boundary } = placement;
      const originalRender = boundary.render;
      const hasOwnRender = Object.hasOwn(boundary, 'render');
      let counted = false;

      const suppressedRender = (): unknown => {
        const slot = findBannerSlotProps(boundary.props.children);
        const channel = slot ? resolvePlacementChannel(slot, page) : placement.channel;
        if (!active || !slot || !policy(channel).banners) return originalRender.call(boundary);

        if (!counted && hasFilledGptBanner(page, slot)) {
          counted = true;
          queueMicrotask(() => {
            if (active) onBlocked('banners', channel);
          });
        }
        return null;
      };

      boundary.render = suppressedRender;
      boundary.forceUpdate();

      return (): void => {
        if (boundary.render !== suppressedRender) return;
        if (hasOwnRender) boundary.render = originalRender;
        else Reflect.deleteProperty(boundary, 'render');
        boundary.forceUpdate();
      };
    },
  });

  return {
    dispose: () => {
      active = false;
      stopBanners();
      stopPlayers();
    },
  };
}
