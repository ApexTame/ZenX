import { getChannel } from '~/lib/Kick/getChannel';
import { getReplayChatTimestamps } from '~/lib/Kick/getChat';
import { getVodReplaySource } from '~/lib/Kick/getVideo';

interface HeatmapSnapshot {
  videoId: string;
  status: 'loading' | 'ready' | 'error';
  activity: number[];
  progress: number;
}

export function createVodChatHeatmapStore() {
  let snapshot: HeatmapSnapshot = { videoId: '', status: 'loading', activity: [], progress: 0 };
  let controller: AbortController | null = null;
  const listeners = new Set<() => void>();
  const cache = new Map<string, HeatmapSnapshot>();
  const publish = (next: HeatmapSnapshot): void => {
    snapshot = next;
    listeners.forEach((listener) => listener());
  };
  const cancel = (): void => {
    controller?.abort();
    controller = null;
  };
  const load = (channelSlug: string, videoId: string, duration: number): void => {
    if (!Number.isFinite(duration) || duration <= 0 || (snapshot.videoId === videoId && snapshot.status !== 'error'))
      return;
    cancel();
    const cached = cache.get(videoId);
    if (cached) {
      publish(cached);
      return;
    }
    const request = new AbortController();
    controller = request;
    const { signal } = request;
    const bins = Math.min(96, Math.max(24, Math.ceil(duration / 300)));
    const activity = Array<number>(bins).fill(0);
    publish({ videoId, status: 'loading', activity: [], progress: 0 });

    void (async (): Promise<void> => {
      const channel = await getChannel(channelSlug, signal);
      signal.throwIfAborted();
      const source = await getVodReplaySource(videoId, channel.id, channel.slug, signal);
      signal.throwIfAborted();
      const completed = Array<boolean>(bins).fill(false);
      let next = 0;
      let loaded = 0;
      let published = 0;
      let lastPublish = 0;
      const sample = async (): Promise<void> => {
        while (next < bins) {
          signal.throwIfAborted();
          const index = next++;
          const start = source.startedAt + (index / bins) * duration * 1_000;
          const end = source.startedAt + ((index + 1) / bins) * duration * 1_000;
          const timestamps = await getReplayChatTimestamps(channel.id, Math.floor(end), signal);
          signal.throwIfAborted();
          const sampled = timestamps.filter((time) => time >= start && time < end);
          if (sampled.length) {
            // A full page covers only the end of a busy interval. Use its observed rate.
            const span =
              sampled.length > 1 && sampled.length === timestamps.length ? end - Math.min(...sampled) : end - start;
            activity[index] = (sampled.length / Math.max(1_000, span)) * 60_000;
          }
          completed[index] = true;
          // Only expose the completed prefix: the timeline uses it to enable seeking.
          while (completed[loaded]) loaded += 1;
          const now = performance.now();
          if (loaded > published && now - lastPublish >= 200) {
            published = loaded;
            lastPublish = now;
            publish({
              videoId,
              status: 'loading',
              activity: activity.map((rate, index) => (index < loaded ? rate : 0)),
              progress: loaded / bins,
            });
          }
        }
      };
      await Promise.all(Array.from({ length: 3 }, sample));
      signal.throwIfAborted();
      const ready: HeatmapSnapshot = { videoId, status: 'ready', activity, progress: 1 };
      cache.set(videoId, ready);
      if (cache.size > 3) cache.delete(cache.keys().next().value!);
      controller = null;
      publish(ready);
    })().catch((): void => {
      if (signal.aborted || controller !== request) return;
      request.abort();
      controller = null;
      publish({ ...snapshot, status: 'error' });
    });
  };

  return {
    getSnapshot: (): HeatmapSnapshot => snapshot,
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
    load,
    cancel: (): void => {
      cancel();
      snapshot = { videoId: '', status: 'loading', activity: [], progress: 0 };
    },
    dispose: (): void => {
      cancel();
      listeners.clear();
      cache.clear();
    },
  };
}

export type VodChatHeatmapStore = ReturnType<typeof createVodChatHeatmapStore>;
