import { useCallback, useSyncExternalStore } from 'react';
import { readLastLiveTime, subscribeLastLiveTime } from '~/modules/sidebars/sidebar-last-live/lastLiveCache';
const clockListeners = new Set<() => void>();
let now = Date.now();
let clockTimer: ReturnType<typeof setInterval> | undefined;

function subscribeClock(listener: () => void): () => void {
  clockListeners.add(listener);
  if (!clockTimer) {
    now = Date.now();
    clockTimer = setInterval(() => {
      now = Date.now();
      clockListeners.forEach((notify) => notify());
    }, 60_000);
  }
  return (): void => {
    clockListeners.delete(listener);
    if (clockListeners.size) return;
    clearInterval(clockTimer);
    clockTimer = undefined;
  };
}

const readClock = (): number => now;
const skipClock = (): (() => void) => (): void => undefined;

export function useLastLiveClock(active: boolean): number {
  return useSyncExternalStore(active ? subscribeClock : skipClock, readClock, readClock);
}

export function useLastLiveTime(channelSlug: string): number | null {
  const subscribe = useCallback((listener: () => void) => subscribeLastLiveTime(channelSlug, listener), [channelSlug]);
  const getSnapshot = useCallback(() => readLastLiveTime(channelSlug), [channelSlug]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
