import { getKickRoute } from '~/common/kickRoute';
import { watchReactComponents } from '~/composables/UseReactHook';
import { readModuleSetting, setModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import {
  createAdaptiveSpeedController,
  defaultCatchUpStrength,
  isAdaptiveSpeedPlayer,
} from '~/modules/adaptive-speed/adaptiveSpeedController';
import type { AdaptiveSpeedMode, AdaptiveSpeedPlayer } from '~/modules/adaptive-speed/adaptiveSpeedController';

export type { AdaptiveSpeedMode } from '~/modules/adaptive-speed/adaptiveSpeedController';
export const adaptiveSpeedModes: AdaptiveSpeedMode[] = ['adaptive', '0.5', '0.75', '1', '1.25', '1.5', '2'];

const modeSetting = 'adaptive-speed-mode';
const subscribers = new Set<() => void>();
const controllers = new Set<ReturnType<typeof createAdaptiveSpeedController>>();
let snapshot: { mode: AdaptiveSpeedMode } = { mode: 'adaptive' };
let catchUpStrength = defaultCatchUpStrength;

function readMode(value: unknown): AdaptiveSpeedMode {
  if (typeof value !== 'string') return 'adaptive';
  const normalized = value.trim().toLowerCase().replace(/[x×]$/u, '');
  if (normalized === 'adaptive') return 'adaptive';
  return adaptiveSpeedModes.find((mode) => mode !== 'adaptive' && Number(mode) === Number(normalized)) ?? 'adaptive';
}

function configureControllers(): void {
  for (const controller of controllers) controller.configure(snapshot.mode, catchUpStrength);
}

function selectMode(mode: AdaptiveSpeedMode): void {
  const changed = mode !== snapshot.mode;
  if (changed) snapshot = { mode };
  configureControllers();
  if (changed) subscribers.forEach((notify) => notify());
}

export function formatAdaptiveSpeed(mode: AdaptiveSpeedMode): string {
  if (mode === 'adaptive') return 'Adaptive';
  return `${Number(mode).toFixed(2)}×`;
}

export function updateAdaptiveSpeedMode(mode: AdaptiveSpeedMode): void {
  selectMode(mode);
  void setModuleSetting(modeSetting, mode);
}

export const adaptiveSpeed = {
  getSnapshot: (): typeof snapshot => snapshot,
  subscribe(notify: () => void): () => void {
    subscribers.add(notify);
    return (): void => {
      subscribers.delete(notify);
    };
  },
  setStrength(value: number): void {
    catchUpStrength = Number.isFinite(value) ? Math.max(1, Math.min(2, value)) : defaultCatchUpStrength;
    configureControllers();
  },
  start(pageDocument: Document): () => void {
    selectMode(readMode(readModuleSetting(modeSetting)));
    const unsubscribe = subscribeModuleSetting(modeSetting, (value) => selectMode(readMode(value)));
    const players = new Map<string, { controller: ReturnType<typeof createAdaptiveSpeedController>; owners: number }>();
    const identities = new WeakMap<object, number>();
    let sequence = 0;
    const identity = (object: object): number => {
      let id = identities.get(object);
      if (id === undefined) {
        id = ++sequence;
        identities.set(object, id);
      }
      return id;
    };
    const stopWatching = watchReactComponents<
      { videoPlayer?: unknown },
      { video: HTMLVideoElement; player: AdaptiveSpeedPlayer }
    >({
      document: pageDocument,
      identify: (fiber) => {
        const route = getKickRoute(
          pageDocument.location.pathname,
          pageDocument.location.search,
          pageDocument.location.hostname,
        );
        if (route.kind !== 'channel') return null;
        const player = fiber.memoizedProps?.videoPlayer;
        if (!isAdaptiveSpeedPlayer(player)) return null;
        try {
          const video = player.getHTMLVideoElement();
          if (
            !(video instanceof HTMLVideoElement) ||
            video.ownerDocument !== pageDocument ||
            !video.isConnected ||
            video.id !== 'video-player'
          )
            return null;
          return {
            key: `${pageDocument.location.pathname}:${identity(video)}:${identity(player)}`,
            data: { video, player },
          };
        } catch {
          return null;
        }
      },
      hook: (_fiber, { video, player }) => {
        const key = `${pageDocument.location.pathname}:${identity(video)}:${identity(player)}`;
        let entry = players.get(key);
        if (!entry) {
          const controller = createAdaptiveSpeedController(video, player);
          controller.configure(snapshot.mode, catchUpStrength);
          entry = { controller, owners: 0 };
          players.set(key, entry);
          controllers.add(controller);
        }
        const mounted = entry;
        mounted.owners += 1;
        return (): void => {
          mounted.owners -= 1;
          if (mounted.owners !== 0) return;
          mounted.controller.dispose();
          controllers.delete(mounted.controller);
          players.delete(key);
        };
      },
    });
    return (): void => {
      unsubscribe();
      stopWatching();
    };
  },
};
