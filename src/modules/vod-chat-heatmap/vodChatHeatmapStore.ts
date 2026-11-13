import { getChannel } from '~/lib/Kick/getChannel';
import { getReplayChatSample } from '~/lib/Kick/getChat';
import { getVodReplaySource } from '~/lib/Kick/getVideo';
import { getEmoteLoadState, getLoadedEmotes, subscribeToEmotes } from '~/store/emotes/emoteStore';
import { analyzeTimelineSample, createTimelineBin, getTimelineMarkers } from './vodChatTimeline';
import type { TimelineBin, TimelineMarker } from './vodChatTimeline';
import type { EmoteMap } from '~/types/emotes';

export interface HeatmapSnapshot {
  videoId: string;
  status: 'loading' | 'ready' | 'error';
  activity: number[];
  progress: number;
  bins: TimelineBin[];
  markers: TimelineMarker[];
}

const emptySnapshot = (): HeatmapSnapshot => ({
  videoId: '',
  status: 'loading',
  activity: [],
  progress: 0,
  bins: [],
  markers: [],
});

function yieldToPlayer(signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = (): void => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, 0);
    signal.addEventListener('abort', abort, { once: true });
  });
}

export function createVodChatHeatmapStore() {
  let snapshot = emptySnapshot();
  let controller: AbortController | null = null;
  let stopEmotes: (() => void) | null = null;
  const listeners = new Set<() => void>();
  const cache = new Map<string, HeatmapSnapshot>();
  const publish = (next: HeatmapSnapshot): void => {
    snapshot = next;
    listeners.forEach((listener) => listener());
  };
  const cancel = (): void => {
    stopEmotes?.();
    stopEmotes = null;
    controller?.abort();
    controller = null;
  };
  const load = (channelSlug: string, videoId: string, duration: number): void => {
    if (!Number.isFinite(duration) || duration <= 0 || (snapshot.videoId === videoId && snapshot.status !== 'error'))
      return;
    cancel();
    const cached = cache.get(videoId);
    if (cached) {
      cache.delete(videoId);
      cache.set(videoId, cached);
      publish(cached);
      return;
    }
    const request = new AbortController();
    controller = request;
    const { signal } = request;
    const count = Math.min(96, Math.max(24, Math.ceil(duration / 300)));
    const bins = Array.from({ length: count }, (_, index) =>
      createTimelineBin((index / count) * duration, ((index + 1) / count) * duration),
    );
    publish({ videoId, status: 'loading', bins, markers: [], activity: bins.map(() => 0), progress: 0 });

    void (async (): Promise<void> => {
      const channel = await getChannel(channelSlug, signal);
      signal.throwIfAborted();
      const source = await getVodReplaySource(videoId, channel.id, channel.slug, signal);
      signal.throwIfAborted();
      const pages: unknown[][] = Array.from({ length: count }, () => []);
      const analyzedWith = new Array<EmoteMap>(count);
      const emptyEmotes: EmoteMap = new Map();
      const emotes = () => (getEmoteLoadState().channelSlug === channelSlug ? getLoadedEmotes() : emptyEmotes);
      let next = 0;
      let completed = 0;
      let lastPublish = 0;
      const state = (status: HeatmapSnapshot['status']): HeatmapSnapshot => ({
        videoId,
        status,
        bins: [...bins],
        activity: bins.map((bin) => bin.rate),
        markers: getTimelineMarkers(bins),
        progress: completed / count,
      });
      const sample = async (): Promise<void> => {
        while (next < count) {
          signal.throwIfAborted();
          const index = next++;
          const bin = bins[index];
          const messages = await getReplayChatSample(
            channel.id,
            Math.floor(source.startedAt + bin.end * 1_000),
            signal,
          );
          signal.throwIfAborted();
          pages[index] = messages;
          analyzedWith[index] = emotes();
          bins[index] = analyzeTimelineSample(messages, bin, source.startedAt, analyzedWith[index]);
          completed += 1;
          const now = performance.now();
          if (now - lastPublish >= 200) {
            lastPublish = now;
            publish(state('loading'));
          }
        }
      };
      await Promise.all(Array.from({ length: 3 }, sample));
      signal.throwIfAborted();
      const reconcileEmotes = async (loadedEmotes: EmoteMap): Promise<void> => {
        let chunkStarted = performance.now();
        for (let index = 0; index < count; index += 1) {
          signal.throwIfAborted();
          if (analyzedWith[index] !== loadedEmotes) {
            bins[index] = analyzeTimelineSample(pages[index], bins[index], source.startedAt, loadedEmotes);
            analyzedWith[index] = loadedEmotes;
          }
          if (performance.now() - chunkStarted >= 6) {
            await yieldToPlayer(signal);
            signal.throwIfAborted();
            chunkStarted = performance.now();
          }
        }
      };
      const publishReady = (): void => {
        const ready = state('ready');
        cache.set(videoId, ready);
        if (cache.size > 3) cache.delete(cache.keys().next().value!);
        publish(ready);
      };
      let ready = false;
      let refreshing = false;
      let pending = false;
      const refreshEmotes = (): void => {
        if (!ready || signal.aborted || getEmoteLoadState().channelSlug !== channelSlug) return;
        pending = true;
        if (refreshing) return;
        refreshing = true;
        void (async (): Promise<void> => {
          while (pending && !signal.aborted) {
            pending = false;
            if (getEmoteLoadState().channelSlug !== channelSlug) return;
            const current = emotes();
            if (analyzedWith.every((previous) => previous === current)) continue;
            await reconcileEmotes(current);
            signal.throwIfAborted();
            if (getEmoteLoadState().channelSlug === channelSlug) publishReady();
          }
        })()
          // Keep the usable activity timeline if provider enrichment fails.
          .catch(() => undefined)
          .finally(() => {
            refreshing = false;
            if (pending && !signal.aborted) refreshEmotes();
          });
      };
      // Retain only this active VOD's bounded pages; cancellation releases the subscription and pages.
      stopEmotes = subscribeToEmotes(refreshEmotes);
      await reconcileEmotes(emotes());
      signal.throwIfAborted();
      ready = true;
      publishReady();
      refreshEmotes();
    })().catch((): void => {
      if (signal.aborted || controller !== request) return;
      cancel();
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
      snapshot = emptySnapshot();
    },
    dispose: (): void => {
      cancel();
      listeners.clear();
      cache.clear();
    },
  };
}

export type VodChatHeatmapStore = ReturnType<typeof createVodChatHeatmapStore>;
