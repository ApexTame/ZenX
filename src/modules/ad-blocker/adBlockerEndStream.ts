import { asRecord } from '~/common/objects';
import { getReactRoot, patchReactRenderer, visitReactFibers, watchReactComponents } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import { getAdBlockerChannel, normalizeAdBlockerChannel } from './adBlockerState';

interface EndStreamOptions {
  enabled: (channel?: string) => boolean;
  onBlocked: (channel: string) => void;
  document?: Document;
}

function resetPlayer(fiber: ReactFiber, destroyManager: boolean): void {
  let reset: (() => void) | undefined;
  for (let hook = fiber.memoizedState; hook; hook = hook.next) {
    const value = asRecord(Array.isArray(hook.memoizedState) ? hook.memoizedState[0] : hook.memoizedState);
    const manager = asRecord(value?.current);
    if (
      destroyManager &&
      manager &&
      typeof manager.destroy === 'function' &&
      typeof manager.getRemainingTime === 'function' &&
      typeof manager.setVolume === 'function'
    ) {
      try {
        manager.destroy();
      } catch {
        // Kick may already be disposing its ad manager.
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
  reset?.();
}

export function startEndStreamAds(options: EndStreamOptions): { refresh: () => void; dispose: () => void } {
  const pageDocument = options.document ?? document;
  const states = new WeakMap<ReactFiber, { blocked: boolean; channel: string }>();
  const players = new Set<ReactFiber>();
  let active = true;
  const channelFor = (props: Record<string, unknown>): string => {
    const targeting = asRecord(asRecord(props.config)?.targeting);
    const name = targeting?.creator_name ?? targeting?.username;
    const channel = Array.isArray(name) ? name[0] : name;
    return (
      (typeof channel === 'string' && normalizeAdBlockerChannel(channel)) ||
      getAdBlockerChannel(pageDocument.defaultView ?? window)
    );
  };
  const stopWatching = watchReactComponents<Record<string, unknown>, string>({
    document: pageDocument,
    identify: (fiber) => {
      const props = fiber.memoizedProps;
      if (
        typeof fiber.type !== 'function' ||
        !props ||
        typeof props.enabled !== 'boolean' ||
        asRecord(props.config)?.position !== 'postroll' ||
        typeof props.contentVolume !== 'number' ||
        !asRecord(props.controlLabels)
      )
        return null;
      const channel = channelFor(props);
      return { key: `${channel}:${options.enabled(channel)}`, data: channel };
    },
    hook: (fiber, channel) => {
      players.add(fiber);
      const state = states.get(fiber) ??
        (fiber.alternate && states.get(fiber.alternate)) ?? {
          blocked: false,
          channel,
        };
      states.set(fiber, state);
      if (fiber.alternate) states.set(fiber.alternate, state);
      const restore = patchReactRenderer(fiber, (original) => {
        return function (props): unknown {
          const currentChannel = channelFor(props);
          const blocked = active && options.enabled(currentChannel) && props.enabled === true;
          // Keep every native hook running, including its SDK cleanup effects.
          const result = original.call(this, blocked ? { ...props, enabled: false } : props);
          if (blocked && (!state.blocked || state.channel !== currentChannel)) {
            queueMicrotask(() => {
              if (active) options.onBlocked(currentChannel);
            });
          }
          state.blocked = blocked;
          state.channel = currentChannel;
          return result;
        };
      });
      resetPlayer(fiber, options.enabled(channel));
      return (): void => {
        players.delete(fiber);
        restore();
      };
    },
  });
  const mountedPlayers = (): ReactFiber[] => {
    const mounted: ReactFiber[] = [];
    const root = getReactRoot(pageDocument);
    if (root)
      visitReactFibers(root, (fiber) => {
        if (players.has(fiber) || (fiber.alternate && players.has(fiber.alternate))) mounted.push(fiber);
      });
    return mounted;
  };
  return {
    refresh: (): void => {
      if (!active) return;
      for (const fiber of mountedPlayers()) {
        const channel = channelFor(asRecord(fiber.memoizedProps) ?? {});
        resetPlayer(fiber, options.enabled(channel));
      }
    },
    dispose: (): void => {
      if (!active) return;
      active = false;
      const mounted = mountedPlayers();
      stopWatching();
      mounted.forEach((fiber) => resetPlayer(fiber, false));
    },
  };
}
