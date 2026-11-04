import { getKickRoute, getKickRouteKey } from '~/common/kickRoute';
import { watchReactComponents } from '~/composables/UseReactHook';
import { readModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import { createAdaptiveSpeedController } from '~/modules/adaptive-speed/adaptiveSpeedController';
import { isAdaptiveSpeedPlayer } from '~/modules/adaptive-speed/adaptiveSpeedPlayer';
import type { AdaptiveSpeedPlayer } from '~/modules/adaptive-speed/adaptiveSpeedPlayer';
import {
  adaptiveSpeedStrengthSettingId,
  normalizeAdaptiveSpeedStrength,
} from '~/modules/adaptive-speed/adaptiveSpeedSettings';
import { isRefreshingStream, streamRefreshEvent } from '~/modules/refresh-stream/refreshStreamState';

export function startAdaptiveSpeed(pageDocument: Document = document): () => void {
  let strength = normalizeAdaptiveSpeedStrength(readModuleSetting(adaptiveSpeedStrengthSettingId));
  const unsubscribe = subscribeModuleSetting(adaptiveSpeedStrengthSettingId, (value) => {
    strength = normalizeAdaptiveSpeedStrength(value);
  });
  const identities = new WeakMap<AdaptiveSpeedPlayer, number>();
  let sequence = 0;
  const identity = (value: AdaptiveSpeedPlayer): number => {
    let id = identities.get(value);
    if (id === undefined) {
      id = ++sequence;
      identities.set(value, id);
    }
    return id;
  };
  const route = (): ReturnType<typeof getKickRoute> =>
    getKickRoute(pageDocument.location.pathname, pageDocument.location.search, pageDocument.location.hostname);
  const bindings = new Map<string, { owners: number; dispose: () => void }>();
  const stopHosts = watchReactComponents<{ videoPlayer?: unknown }, AdaptiveSpeedPlayer>({
    document: pageDocument,
    identify: (fiber) => {
      const player = fiber.memoizedProps?.videoPlayer;
      if (!isAdaptiveSpeedPlayer(player)) return null;
      const currentRoute = route();
      if (currentRoute.kind !== 'channel' && currentRoute.kind !== 'event') return null;
      return { key: `${identity(player)}:${getKickRouteKey(currentRoute)}`, data: player };
    },
    hook: (_fiber, player) => {
      const routeKey = getKickRouteKey(route());
      const bindingKey = `${identity(player)}:${routeKey}`;
      let binding = bindings.get(bindingKey);
      if (!binding) {
        let video: HTMLVideoElement | null = null;
        let controller: ReturnType<typeof createAdaptiveSpeedController> | null = null;
        const nativeListeners = new Set<string>();
        const release = (): void => {
          if (video && controller) video.removeEventListener(streamRefreshEvent, controller.interrupt);
          controller?.dispose();
          controller = null;
          video = null;
        };
        const synchronize = (): void => {
          try {
            const nextVideo = player.getHTMLVideoElement();
            if (nextVideo === video) return;
            release();
            if (
              !(nextVideo instanceof HTMLVideoElement) ||
              !nextVideo.isConnected ||
              nextVideo.ownerDocument !== pageDocument ||
              nextVideo.id !== 'video-player'
            )
              return;
            const mountedVideo = nextVideo;
            video = mountedVideo;
            controller = createAdaptiveSpeedController(mountedVideo, player, {
              streamKey: routeKey,
              strength: () => strength,
              canRun: () => getKickRouteKey(route()) === routeKey && !isRefreshingStream(mountedVideo),
            });
            mountedVideo.addEventListener(streamRefreshEvent, controller.interrupt);
          } catch {
            release();
          }
        };
        for (const event of ['Ready', 'Playing']) {
          try {
            player.addEventListener(event, synchronize);
            nativeListeners.add(event);
          } catch {
            continue;
          }
        }
        synchronize();
        binding = {
          owners: 0,
          dispose: (): void => {
            for (const event of nativeListeners) {
              try {
                player.removeEventListener(event, synchronize);
              } catch {
                continue;
              }
            }
            release();
          },
        };
        bindings.set(bindingKey, binding);
      }
      const mounted = binding;
      mounted.owners += 1;
      return (): void => {
        mounted.owners -= 1;
        if (mounted.owners) return;
        mounted.dispose();
        bindings.delete(bindingKey);
      };
    },
  });
  return (): void => {
    stopHosts();
    unsubscribe();
  };
}
