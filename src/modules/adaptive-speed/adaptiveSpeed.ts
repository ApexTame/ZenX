import { getKickRoute } from '~/common/kickRoute';
import { watchReactComponents } from '~/composables/UseReactHook';
import { readModuleSetting, setModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import { isAdaptiveSpeedPlayer } from '~/modules/adaptive-speed/adaptiveSpeedPlayer';
import type { AdaptiveSpeedPlayer } from '~/modules/adaptive-speed/adaptiveSpeedPlayer';
import { createAdaptiveSpeedSession } from '~/modules/adaptive-speed/adaptiveSpeedSession';

export type AdaptiveSpeedMode = 'adaptive' | '0.5' | '0.75' | '1' | '1.25' | '1.5' | '2';
export const adaptiveSpeedModes: AdaptiveSpeedMode[] = ['adaptive', '0.5', '0.75', '1', '1.25', '1.5', '2'];
const modeSettingId = 'adaptive-speed-mode';

function normalizeAdaptiveSpeedMode(value: unknown): AdaptiveSpeedMode {
  if (typeof value !== 'string') return 'adaptive';
  if (value.toLowerCase() === 'adaptive') return 'adaptive';
  const speed = Number(value.replace(/[x×]$/iu, ''));
  return adaptiveSpeedModes.find((mode) => mode !== 'adaptive' && Number(mode) === speed) ?? 'adaptive';
}

export function formatAdaptiveSpeed(mode: AdaptiveSpeedMode): string {
  return mode === 'adaptive' ? 'Adaptive' : `${Number(mode).toFixed(2)}×`;
}

type Session = ReturnType<typeof createAdaptiveSpeedSession>;
let snapshot: { mode: AdaptiveSpeedMode } = { mode: 'adaptive' };
let strength = 1;
const listeners = new Set<() => void>();
const sessions = new Set<Session>();

function setMode(mode: AdaptiveSpeedMode): void {
  if (snapshot.mode === mode) return;
  snapshot = { mode };
  sessions.forEach((session) => session.configure(mode, strength));
  listeners.forEach((listener) => listener());
}

export const adaptiveSpeed = {
  getSnapshot: (): typeof snapshot => snapshot,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return (): void => {
      listeners.delete(listener);
    };
  },
  setStrength(value: number): void {
    const next = Number.isFinite(value) ? Math.min(2, Math.max(1, value)) : 1;
    if (next === strength) return;
    strength = next;
    sessions.forEach((session) => session.configure(snapshot.mode, strength));
  },
  start(pageDocument: Document, pageWindow: Window): () => void {
    setMode(normalizeAdaptiveSpeedMode(readModuleSetting(modeSettingId)));
    const unsubscribe = subscribeModuleSetting(modeSettingId, (value) => setMode(normalizeAdaptiveSpeedMode(value)));
    const identities = new WeakMap<object, number>();
    const mounted = new Map<string, { session: Session; owners: number }>();
    let nextIdentity = 0;
    const identify = (value: object): number => {
      if (!identities.has(value)) identities.set(value, nextIdentity++);
      return identities.get(value)!;
    };
    const stopHosts = watchReactComponents<
      { videoPlayer?: unknown },
      { player: AdaptiveSpeedPlayer; video: HTMLVideoElement }
    >({
      document: pageDocument,
      identify: (fiber) => {
        const player = fiber.memoizedProps?.videoPlayer;
        if (!isAdaptiveSpeedPlayer(player)) return null;
        const route = getKickRoute(
          pageDocument.location.pathname,
          pageDocument.location.search,
          pageDocument.location.hostname,
        );
        if (route.kind !== 'channel') return null;
        try {
          const video = player.getHTMLVideoElement();
          if (!(video instanceof HTMLVideoElement) || !video.isConnected || video.id !== 'video-player') return null;
          return {
            key: `${pageDocument.location.pathname}:${identify(player)}:${identify(video)}`,
            data: { player, video },
          };
        } catch {
          return null;
        }
      },
      hook: (_fiber, { player, video }) => {
        const key = `${pageDocument.location.pathname}:${identify(player)}:${identify(video)}`;
        let entry = mounted.get(key);
        if (!entry) {
          const session = createAdaptiveSpeedSession(video, player, pageWindow);
          entry = { session, owners: 0 };
          mounted.set(key, entry);
          sessions.add(session);
          session.configure(snapshot.mode, strength);
        }
        entry.owners += 1;
        const current = entry;
        return (): void => {
          current.owners -= 1;
          if (current.owners) return;
          current.session.release();
          sessions.delete(current.session);
          mounted.delete(key);
        };
      },
    });
    return (): void => {
      stopHosts();
      unsubscribe();
    };
  },
};

export function updateAdaptiveSpeedMode(mode: AdaptiveSpeedMode): void {
  setMode(mode);
  void setModuleSetting(modeSettingId, mode);
}
