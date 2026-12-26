import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { HttpError, sleepAbortable, withTimeoutSignal } from '~/lib/http';
import { getChannelLastLiveTime } from '~/lib/Kick/getVideo';
import { useNativeSidebar, useSidebarRows } from '~/modules/layout/sidebars/core/sidebarStore';

export const SidebarLastLiveSettingId = 'sidebar-last-live';
export const SidebarLastLiveFormatSettingId = 'sidebar-last-live-format';

const RequestTimeoutMs = 10_000;
const RetryDelayMs = 2_000;
const EditorCacheLifetimeMs = 5 * 60_000;
const MaxConcurrentRequests = 6;
const ClockIntervalMs = 60_000;

const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const relativeFormatter = new Intl.RelativeTimeFormat(undefined, { numeric: 'always' });
const timeUnits: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 86_400_000],
  ['month', 30 * 86_400_000],
  ['week', 7 * 86_400_000],
  ['day', 86_400_000],
  ['hour', 3_600_000],
  ['minute', 60_000],
];

export function formatLastLive(timestamp: number, format: string, now: number): string {
  if (format === 'date') return dateFormatter.format(timestamp);
  const elapsed = Math.max(0, now - timestamp);
  for (const [unit, duration] of timeUnits) {
    if (elapsed >= duration) return relativeFormatter.format(-Math.floor(elapsed / duration), unit);
  }
  return 'Just now';
}

// --- Shared Request Cache ---

interface PendingRequest {
  controller: AbortController;
  promise: Promise<void>;
  consumers: number;
}

const cachedTimes = new Map<string, { timestamp: number | null; fetchedAt: number }>();
const pendingRequests = new Map<string, PendingRequest>();

function readCachedTimes(slugs: readonly string[]): Map<string, number | null> {
  const result = new Map<string, number | null>();
  for (const slug of slugs) {
    const cached = cachedTimes.get(slug);
    if (cached) result.set(slug, cached.timestamp);
  }
  return result;
}

export function invalidateLastLiveTime(channelSlug: string): void {
  pendingRequests.get(channelSlug)?.controller.abort();
  pendingRequests.delete(channelSlug);
  cachedTimes.delete(channelSlug);
}

async function fetchLastLiveTime(channelSlug: string, signal: AbortSignal): Promise<void> {
  if (signal.aborted || cachedTimes.has(channelSlug)) return;

  let request = pendingRequests.get(channelSlug);
  if (!request) {
    const controller = new AbortController();
    const load = (): Promise<number | null> =>
      getChannelLastLiveTime(channelSlug, withTimeoutSignal(RequestTimeoutMs, controller.signal));
    const promise = load()
      .catch(async (error: unknown) => {
        if (error instanceof HttpError && error.status < 500 && error.status !== 408 && error.status !== 429) {
          throw error;
        }
        const delay = error instanceof HttpError ? error.retryAfterMs : null;
        await sleepAbortable(delay ?? RetryDelayMs, controller.signal);
        return load();
      })
      .then((timestamp) => {
        if (!controller.signal.aborted) cachedTimes.set(channelSlug, { timestamp, fetchedAt: Date.now() });
      })
      .catch(() => undefined)
      .finally(() => {
        if (pendingRequests.get(channelSlug)?.controller === controller) pendingRequests.delete(channelSlug);
      });
    request = { controller, promise, consumers: 0 };
    pendingRequests.set(channelSlug, request);
  }

  request.consumers += 1;
  let released = false;
  const release = (): void => {
    if (released) return;
    released = true;
    request.consumers -= 1;
    if (request.consumers > 0) return;
    queueMicrotask(() => {
      if (request.consumers > 0) return;
      request.controller.abort();
      if (pendingRequests.get(channelSlug) === request) pendingRequests.delete(channelSlug);
    });
  };

  signal.addEventListener('abort', release, { once: true });
  try {
    await request.promise;
  } finally {
    signal.removeEventListener('abort', release);
    release();
  }
}

async function loadBatchedTimes(
  slugs: readonly string[],
  signal: AbortSignal,
  visibleCount: number,
  onVisibleReady: (times: Map<string, number | null>) => void,
): Promise<Map<string, number | null>> {
  const runBatch = async (batch: readonly string[]): Promise<void> => {
    const queue = batch.values();
    const worker = async (): Promise<void> => {
      for (const slug of queue) {
        if (signal.aborted) return;
        await fetchLastLiveTime(slug, signal);
      }
    };
    await Promise.all(Array.from({ length: Math.min(MaxConcurrentRequests, batch.length) }, worker));
  };

  await runBatch(slugs.slice(0, visibleCount));
  if (signal.aborted) return new Map();
  onVisibleReady(readCachedTimes(slugs));
  await runBatch(slugs.slice(visibleCount));
  return readCachedTimes(slugs);
}

// --- Shared Relative Clock ---

const clockListeners = new Set<() => void>();
let clockNow = Date.now();
let clockTimer: ReturnType<typeof setInterval> | undefined;

function subscribeClock(listener: () => void): () => void {
  clockListeners.add(listener);
  if (!clockTimer) {
    clockNow = Date.now();
    clockTimer = setInterval(() => {
      clockNow = Date.now();
      clockListeners.forEach((notify) => notify());
    }, ClockIntervalMs);
  }
  return (): void => {
    clockListeners.delete(listener);
    if (clockListeners.size) return;
    clearInterval(clockTimer);
    clockTimer = undefined;
  };
}

const readClock = (): number => clockNow;
const noopSubscribe = (): (() => void) => (): void => undefined;

export function useLastLiveClock(active: boolean): number {
  return useSyncExternalStore(active ? subscribeClock : noopSubscribe, readClock, readClock);
}

// --- Hooks ---

function useLastLiveTimes(
  channelSlugs: readonly string[],
  visibleCount = channelSlugs.length,
): Map<string, number | null> {
  const unique = [...new Set(channelSlugs)];
  const key = unique.toSorted().join('\0');
  const visibleKey = unique.slice(0, visibleCount).sort().join('\0');

  const cached = useMemo(() => readCachedTimes(key ? key.split('\0') : []), [key]);
  const [result, setResult] = useState<{ key: string; times: Map<string, number | null> }>({
    key: '',
    times: new Map(),
  });

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();

    const allSlugs = key.split('\0');
    const visibleSet = new Set(visibleKey ? visibleKey.split('\0') : []);
    const orderedSlugs = [...visibleSet, ...allSlugs.filter((slug) => !visibleSet.has(slug))];

    const publish = (times: Map<string, number | null>): void => {
      if (!controller.signal.aborted) setResult({ key, times });
    };
    loadBatchedTimes(orderedSlugs, controller.signal, visibleSet.size, publish).then(publish);
    return (): void => {
      controller.abort();
    };
  }, [key, visibleKey]);

  return result.key === key ? result.times : cached;
}

export function useLastLiveTime(channelSlug: string | undefined): number | null {
  // The editor can be used without the sidebar's live-transition observer.
  useEffect(() => {
    if (!channelSlug) return;
    const cached = cachedTimes.get(channelSlug);
    if (cached && Date.now() - cached.fetchedAt >= EditorCacheLifetimeMs) cachedTimes.delete(channelSlug);
  }, [channelSlug]);

  const times = useLastLiveTimes(channelSlug ? [channelSlug] : []);
  return channelSlug ? (times.get(channelSlug) ?? null) : null;
}

export function useSidebarLastLive() {
  const rows = useSidebarRows();
  const { channels, load } = useNativeSidebar();
  useEffect(load, [load]);

  useEffect(() => {
    for (const channel of channels) {
      if (channel.isLive) invalidateLastLiveTime(channel.channelSlug);
    }
    for (const { channel } of rows) {
      if (channel.isLive) invalidateLastLiveTime(channel.channelSlug);
    }
  }, [channels, rows]);

  const visibleOffline = rows.filter(({ channel }) => !channel.isLive).map(({ channel }) => channel.channelSlug);
  const allOffline = channels.filter((channel) => !channel.isLive).map((channel) => channel.channelSlug);
  const times = useLastLiveTimes([...visibleOffline, ...allOffline], new Set(visibleOffline).size || 5);
  return { rows, times };
}
