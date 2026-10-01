import { asRecord } from '~/common/objects';
import { getChannelLastLiveTime } from '~/lib/Kick/getVideo';

interface LastLiveRecord {
  timestamp: number | null;
  checkedAt: number;
}

const storageKey = 'zenx-sidebar-last-live:v1';
const refreshInterval = 300_000;
const maxCacheAge = 86_400_000;
const cacheLimit = 500;
const cache = readCache();
const listeners = new Map<string, Set<() => void>>();
const requests = new Map<string, AbortController>();

function readCache(): Map<string, LastLiveRecord> {
  const records = new Map<string, LastLiveRecord>();
  try {
    const stored = asRecord(JSON.parse(localStorage.getItem(storageKey) ?? '{}'));
    const now = Date.now();
    for (const [slug, value] of Object.entries(stored ?? {}).slice(-cacheLimit)) {
      const record = asRecord(value);
      if (
        !/^[a-z0-9_-]+$/u.test(slug) ||
        !record ||
        typeof record.checkedAt !== 'number' ||
        !Number.isFinite(record.checkedAt) ||
        record.checkedAt > now ||
        record.checkedAt < now - maxCacheAge ||
        (record.timestamp !== null &&
          (typeof record.timestamp !== 'number' ||
            !Number.isFinite(record.timestamp) ||
            record.timestamp <= 0 ||
            record.timestamp > now))
      ) {
        continue;
      }
      records.set(slug, { timestamp: record.timestamp, checkedAt: record.checkedAt });
    }
  } catch {
    // The feature still works when site storage is unavailable.
  }
  return records;
}

function saveCache(): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries([...cache].slice(-cacheLimit))));
  } catch {
    // Keep the current page's cached values if site storage is full or disabled.
  }
}

export function readLastLiveTime(channelSlug: string): number | null {
  return cache.get(channelSlug)?.timestamp ?? null;
}

export function invalidateLastLiveTime(channelSlug: string): void {
  requests.get(channelSlug)?.abort();
  requests.delete(channelSlug);
  if (!cache.delete(channelSlug)) return;
  saveCache();
  listeners.get(channelSlug)?.forEach((notify) => notify());
}

export function subscribeLastLiveTime(channelSlug: string, listener: () => void): () => void {
  let subscribers = listeners.get(channelSlug);
  if (!subscribers) {
    subscribers = new Set();
    listeners.set(channelSlug, subscribers);
  }
  subscribers.add(listener);

  const cached = cache.get(channelSlug);
  if ((!cached || cached.checkedAt < Date.now() - refreshInterval) && !requests.has(channelSlug)) {
    const controller = new AbortController();
    requests.set(channelSlug, controller);
    void getChannelLastLiveTime(channelSlug, controller.signal)
      .then((timestamp) => {
        if (controller.signal.aborted) return;
        cache.delete(channelSlug);
        cache.set(channelSlug, { timestamp, checkedAt: Date.now() });
        if (cache.size > cacheLimit) {
          const oldest = [...cache.keys()].find((slug) => !listeners.has(slug));
          if (oldest) cache.delete(oldest);
        }
        saveCache();
        listeners.get(channelSlug)?.forEach((notify) => notify());
      })
      .catch(() => undefined)
      .finally(() => {
        if (requests.get(channelSlug) === controller) requests.delete(channelSlug);
      });
  }

  return (): void => {
    subscribers.delete(listener);
    if (subscribers.size) return;
    listeners.delete(channelSlug);
    requests.get(channelSlug)?.abort();
    requests.delete(channelSlug);
  };
}
