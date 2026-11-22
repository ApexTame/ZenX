import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useSidebarRows } from '~/modules/layout/sidebars/sidebarHosts';
import { useNativeSidebar } from '~/modules/layout/sidebars/useNativeSidebar';
import {
  invalidateLastLiveTime,
  loadLastLiveTimes,
  readLastLiveTimes,
} from '~/modules/layout/sidebars/sidebar-last-live/lastLiveTimes';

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

export function useLastLiveTime(channelSlug: string | undefined): number | null {
  const times = useLastLiveTimes(channelSlug ? [channelSlug] : []);
  return channelSlug ? (times.get(channelSlug) ?? null) : null;
}

function useLastLiveTimes(channelSlugs: string[], visibleCount = channelSlugs.length): Map<string, number | null> {
  const unique = [...new Set(channelSlugs)];
  const key = JSON.stringify(unique.toSorted());
  const visibleKey = JSON.stringify(unique.slice(0, visibleCount).sort());
  const cached = useMemo(() => readLastLiveTimes(JSON.parse(key) as string[]), [key]);
  const [result, setResult] = useState({ key: '', times: new Map<string, number | null>() });
  const lifetime = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return (): void => {
      controller.abort();
      lifetime.current = null;
    };
  }, []);

  useEffect(() => {
    const controller = lifetime.current;
    if (!controller) return;
    const visible = JSON.parse(visibleKey) as string[];
    const slugs = [...visible, ...(JSON.parse(key) as string[]).filter((slug) => !visible.includes(slug))];
    if (!slugs.length) return;
    let active = true;
    const publish = (times: Map<string, number | null>): void => {
      if (active && !controller.signal.aborted) setResult({ key, times });
    };
    void loadLastLiveTimes(slugs, controller.signal, visible.length, publish).then(publish);
    return (): void => {
      active = false;
    };
  }, [key, visibleKey]);

  if (result.key === key) return result.times;
  return cached;
}

export function useSidebarLastLive() {
  const rows = useSidebarRows();
  const { channels, load } = useNativeSidebar();
  useEffect(load, [load]);

  useEffect(() => {
    channels.filter((channel) => channel.isLive).forEach((channel) => invalidateLastLiveTime(channel.channelSlug));
    rows.filter(({ channel }) => channel.isLive).forEach(({ channel }) => invalidateLastLiveTime(channel.channelSlug));
  }, [channels, rows]);

  const visible = rows.filter(({ channel }) => !channel.isLive).map(({ channel }) => channel.channelSlug);
  const offline = channels.filter((channel) => !channel.isLive).map((channel) => channel.channelSlug);
  const times = useLastLiveTimes([...visible, ...offline], new Set(visible).size || 5);
  return { rows, times };
}
