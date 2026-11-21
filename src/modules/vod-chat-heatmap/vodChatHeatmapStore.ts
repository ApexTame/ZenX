import { getChannel } from '~/lib/Kick/getChannel';
import { getReplayChatSample } from '~/lib/Kick/getChat';
import { getVodReplaySource } from '~/lib/Kick/getVideo';
import { getEmoteLoadState, getLoadedEmotes, subscribeToEmotes } from '~/store/emotes/emoteStore';
import { analyzeTimelineSample, createTimelineBin, getTimelineMarkers } from './vodChatTimeline';
import type { TimelineBin, TimelineMarker } from './vodChatTimeline';
import type { EmoteMap } from '~/types/emotes';

export interface HeatmapSnapshot {
  videoId: string;
  duration: number;
  status: 'loading' | 'ready' | 'error';
  activity: number[];
  bins: TimelineBin[];
  markers: TimelineMarker[];
}

const emptySnapshot = (): HeatmapSnapshot => ({
  videoId: '',
  duration: 0,
  status: 'loading',
  activity: [],
  bins: [],
  markers: [],
});

const durationMatches = (first: number, second: number): boolean =>
  first > 0 && second > 0 && Math.abs(first - second) <= Math.max(5, Math.max(first, second) * 0.02);

function yieldToPlayer(signal: AbortSignal, delay = 0): Promise<void> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = (): void => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, delay);
    signal.addEventListener('abort', abort, { once: true });
  });
}

function buildBins(duration: number): TimelineBin[] {
  const count = Math.min(96, Math.max(24, Math.ceil(duration / 300)));
  return Array.from({ length: count }, (_, index) =>
    createTimelineBin((index / count) * duration, ((index + 1) / count) * duration),
  );
}

export function createVodChatHeatmapStore() {
  let snapshot = emptySnapshot();
  let authoritativeDuration = false;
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
  const load = (channelSlug: string, videoId: string, rawDuration: number): void => {
    const playerDuration = Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 0;
    if (snapshot.videoId === videoId && snapshot.status !== 'error') {
      // Already loading or ready with the API's authoritative finished VOD duration,
      // or with a matching duration from the video element.
      if (authoritativeDuration) return;
      if (!playerDuration || durationMatches(snapshot.duration, playerDuration)) return;
    }
    cancel();
    authoritativeDuration = false;
    const cached = cache.get(videoId);
    if (cached && (!playerDuration || durationMatches(cached.duration, playerDuration))) {
      cache.delete(videoId);
      cache.set(videoId, cached);
      publish(cached);
      return;
    }
    const request = new AbortController();
    controller = request;
    const { signal } = request;
    let duration = playerDuration;
    let bins = duration > 0 ? buildBins(duration) : [];
    publish({ videoId, duration, status: 'loading', bins, markers: [], activity: bins.map(() => 0) });

    void (async (): Promise<void> => {
      const channel = await getChannel(channelSlug, signal);
      signal.throwIfAborted();
      const source = await getVodReplaySource(videoId, channel.id, channel.slug, signal);
      signal.throwIfAborted();
      // Prefer Kick's finished VOD duration so a pre-roll ad, partial MSE manifest,
      // or reused <video> element from a previous VOD cannot lock in the wrong range.
      if (source.durationSeconds && source.durationSeconds > 0) {
        authoritativeDuration = true;
        if (!durationMatches(duration, source.durationSeconds)) {
          duration = source.durationSeconds;
          bins = buildBins(duration);
          publish({ videoId, duration, status: 'loading', bins, markers: [], activity: bins.map(() => 0) });
        }
      }
      if (duration <= 0) {
        if (controller === request) {
          cancel();
          publish(emptySnapshot());
        }
        return;
      }

      const cachedAuthoritative = cache.get(videoId);
      if (cachedAuthoritative && durationMatches(cachedAuthoritative.duration, duration)) {
        cache.delete(videoId);
        cache.set(videoId, cachedAuthoritative);
        publish(cachedAuthoritative);
        return;
      }

      const count = bins.length;
      const pages: unknown[][] = Array.from({ length: count }, () => []);
      const analyzedWith = new Array<EmoteMap | undefined>(count);
      const emptyEmotes: EmoteMap = new Map();
      const emotes = () => (getEmoteLoadState().channelSlug === channelSlug ? getLoadedEmotes() : emptyEmotes);
      let next = 0;
      let lastPublish = 0;
      const failed = new Set<number>();
      const state = (status: HeatmapSnapshot['status']): HeatmapSnapshot => ({
        videoId,
        duration,
        status,
        bins: [...bins],
        activity: bins.map((bin) => bin.rate),
        markers: getTimelineMarkers(bins),
      });
      const sampleBin = async (index: number): Promise<void> => {
        signal.throwIfAborted();
        const bin = bins[index];
        try {
          const messages = await getReplayChatSample(
            channel.id,
            Math.floor(source.startedAt + bin.end * 1_000),
            signal,
          );
          signal.throwIfAborted();
          pages[index] = messages;
          analyzedWith[index] = emotes();
          bins[index] = analyzeTimelineSample(messages, bin, source.startedAt, analyzedWith[index]!);
          failed.delete(index);
          const now = performance.now();
          if (now - lastPublish >= 200) {
            lastPublish = now;
            publish(state('loading'));
          }
        } catch (error) {
          if (signal.aborted) throw error;
          failed.add(index);
        }
      };
      const sample = async (): Promise<void> => {
        while (next < count) {
          const index = next++;
          await sampleBin(index);
        }
      };
      await Promise.all(Array.from({ length: 3 }, sample));
      signal.throwIfAborted();

      // Retry any isolated bins that hit transient rate limiting during the initial sweep.
      if (failed.size > 0 && failed.size <= Math.ceil(count * 0.35)) {
        await yieldToPlayer(signal, 1_200);
        for (const index of [...failed]) {
          await sampleBin(index);
          if (failed.size > 0) await yieldToPlayer(signal, 150);
        }
        signal.throwIfAborted();
      }

      if (failed.size > Math.floor(count * 0.2) || bins.every((bin) => !bin.loaded)) {
        throw new Error(`Could not load VOD chat timeline (${failed.size}/${count} bins failed).`);
      }

      const reconcileEmotes = async (loadedEmotes: EmoteMap): Promise<void> => {
        let chunkStarted = performance.now();
        for (let index = 0; index < count; index += 1) {
          signal.throwIfAborted();
          if (bins[index].loaded && analyzedWith[index] !== loadedEmotes) {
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
      const complete = failed.size === 0;
      const publishReady = (): void => {
        const ready = state('ready');
        if (complete) {
          cache.set(videoId, ready);
          if (cache.size > 3) cache.delete(cache.keys().next().value!);
        }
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
            if (bins.every((bin, index) => !bin.loaded || analyzedWith[index] === current)) continue;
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
      authoritativeDuration = false;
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
      authoritativeDuration = false;
      snapshot = emptySnapshot();
    },
    dispose: (): void => {
      cancel();
      authoritativeDuration = false;
      listeners.clear();
      cache.clear();
    },
  };
}

export type VodChatHeatmapStore = ReturnType<typeof createVodChatHeatmapStore>;
