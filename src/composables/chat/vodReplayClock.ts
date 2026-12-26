import { watchReactComponents } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import { createObjectId, getNativePlayer, hasMethods } from '~/composables/usePlayerHost';

interface SyncPlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getSyncTime: () => number;
}

interface ClockSegment {
  readonly seconds: number;
  readonly offsetMs: number;
}

function isSyncPlayer(value: unknown): value is SyncPlayer {
  return hasMethods<SyncPlayer>(value, ['getHTMLVideoElement', 'getSyncTime']);
}

export function createVodReplayClock(video: HTMLVideoElement, startedAt: number) {
  let player: SyncPlayer | null = null;
  let segments: readonly ClockSegment[] = [];
  const listeners = new Set<() => void>();
  let lastSample = 0;
  let offsetMs = 0;
  let seekDirection = 0;
  let settled = true;
  let stacked = false;
  let pending: { offset: number; position: number } | null = null;

  const recordOffset = (seconds: number): void => {
    // Returning to a known part of the VOD does not create a new discontinuity.
    if (segments.findLast((entry) => entry.seconds <= seconds)?.offsetMs === offsetMs) return;
    const next = segments.filter((entry) => entry.seconds !== seconds);
    // A resumed VOD may first report its recording clock hours in. Keep elapsed time before that observation.
    if (!next.length && seconds > 0) next.push({ seconds: 0, offsetMs: 0 });
    next.push({ seconds, offsetMs });
    next.sort((a, b) => a.seconds - b.seconds);
    segments = next;
    listeners.forEach((listener) => listener());
  };

  const sample = (): void => {
    if (video.seeking) return;
    try {
      if (player?.getHTMLVideoElement() !== video) return;
      const utc = player.getSyncTime();
      if (!Number.isFinite(utc) || utc <= 0 || utc === lastSample) return;
      lastSample = utc;
      const position = video.currentTime;
      const next = utc - startedAt - Math.floor(position) * 1_000;
      const shift = next - offsetMs;
      // After stacked seeks a stale sample can come from either side, so its direction proves nothing.
      if (Math.abs(shift) > 1_000 && (stacked || shift * seekDirection < 0)) {
        if (!pending || Math.abs(next - pending.offset) > 1_000) {
          pending = { offset: next, position };
          return;
        }
        if (position - pending.position < 1) return;
      }
      const changed = Math.abs(shift) > 1_000;
      if (changed) offsetMs = next;
      if (changed || !settled || !segments.length) recordOffset(position);
      seekDirection = 0;
      settled = true;
      stacked = false;
      pending = null;
    } catch {
      // IVS may throw during attachment. Retry the same player on the next media event.
    }
  };

  const connect = (): void => {
    player = getNativePlayer(video, isSyncPlayer);
    sample();
  };

  const watch = (): (() => void) => {
    const identity = createObjectId();
    const players = new Map<ReactFiber, SyncPlayer>();
    return watchReactComponents<{ videoPlayer?: unknown }, SyncPlayer>({
      document: video.ownerDocument,
      prop: 'videoPlayer',
      identify(fiber) {
        const candidate = fiber.memoizedProps?.videoPlayer;
        if (typeof fiber.type === 'string' || !isSyncPlayer(candidate)) return null;
        try {
          return candidate.getHTMLVideoElement() === video
            ? { key: String(identity(candidate)), data: candidate }
            : null;
        } catch {
          return null;
        }
      },
      hook(fiber, candidate) {
        players.set(fiber, candidate);
        return () => players.delete(fiber);
      },
      afterSync() {
        let next: SyncPlayer | null = null;
        for (const candidate of players.values()) next = candidate;
        if (next === player) return;
        player = next;
        sample();
      },
    });
  };

  return {
    connect,
    watch,
    sample,
    getSnapshot: () => segments,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    offset: (): number => offsetMs,
    seeking(): void {
      const target = startedAt + video.currentTime * 1_000 + offsetMs;
      seekDirection = lastSample ? Math.sign(target - lastSample) : 0;
      stacked = !settled;
      settled = false;
      pending = null;
    },
  };
}
