import { getKickRoute, getKickRouteKey } from '~/common/kickRoute';
import { createObjectId } from '~/composables/usePlayerHost';
import { watchReactComponents } from '~/composables/UseReactHook';
import { readModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import { createAdaptiveSpeedController } from '~/modules/video/adaptive-speed/adaptiveSpeedController';
import { isAdaptiveSpeedPlayer } from '~/modules/video/adaptive-speed/adaptiveSpeedPlayer';
import type { AdaptiveSpeedPlayer } from '~/modules/video/adaptive-speed/adaptiveSpeedPlayer';
import {
  adaptiveSpeedStrengthSettingId,
  normalizeAdaptiveSpeedStrength,
} from '~/modules/video/adaptive-speed/adaptiveSpeedSettings';
import { isRestartingPlayer, playerRestartEvent } from '~/modules/video/restart-player/restartPlayer';

export function startAdaptiveSpeed(pageDocument: Document = document): () => void {
  let strength = normalizeAdaptiveSpeedStrength(readModuleSetting(adaptiveSpeedStrengthSettingId));
  const unsubscribe = subscribeModuleSetting(adaptiveSpeedStrengthSettingId, (value) => {
    strength = normalizeAdaptiveSpeedStrength(value);
  });
  const identity = createObjectId();
  const route = (): ReturnType<typeof getKickRoute> =>
    getKickRoute(pageDocument.location.pathname, pageDocument.location.search, pageDocument.location.hostname);
  const bindings = new Map<string, { owners: number; dispose: () => void }>();
  const stopHosts = watchReactComponents<{ videoPlayer?: unknown }, AdaptiveSpeedPlayer>({
    document: pageDocument,
    prop: 'videoPlayer',
    enabled: () => {
      const { kind } = route();
      return kind === 'channel' || kind === 'event';
    },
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
          if (video && controller) video.removeEventListener(playerRestartEvent, controller.interrupt);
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
            video = nextVideo;
            controller = createAdaptiveSpeedController(nextVideo, player, {
              strength: () => strength,
              canRun: () => getKickRouteKey(route()) === routeKey && !isRestartingPlayer(nextVideo),
            });
            nextVideo.addEventListener(playerRestartEvent, controller.interrupt);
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
      binding.owners += 1;
      return (): void => {
        binding.owners -= 1;
        if (binding.owners) return;
        binding.dispose();
        bindings.delete(bindingKey);
      };
    },
  });
  return (): void => {
    stopHosts();
    unsubscribe();
  };
}
