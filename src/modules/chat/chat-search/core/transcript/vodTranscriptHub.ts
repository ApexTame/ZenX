import { findFiberParent, findReactComponent, getReactRoot } from '~/composables/UseReactHook';
import { hasMethods } from '~/composables/usePlayerHost';
import { getCachedVodTranscriptByVideoId } from '~/db/vodTranscripts';
import type { VodTranscriptCacheRecord } from '~/db/vodTranscripts';
import { resolveVodManifest } from '~/lib/Kick/getVideo';
import type { ResolvedVodManifest as TranscriptSource } from '~/lib/Kick/getVideo';
import {
  loadSubtitleTracks,
  loadVodTranscript,
  restoreCachedTranscript,
} from '~/modules/chat/chat-search/core/transcript/transcriptLoader';
import { EmptyTranscriptIndex } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import type { SubtitleTrack, TranscriptIndex } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import { pickDefaultSubtitleTrack } from '~/modules/chat/chat-search/core/transcript/vttParser';
import { extractIvsManifestUrl, vodPlayback } from '~/store/vodPlayback';

interface PathPlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getPath: () => string;
  getDuration: () => number;
}

const pathPlayerMethods = ['getHTMLVideoElement', 'getPath', 'getDuration'] as const;

function readActivePlayerVodManifest(videoId: string): { manifestUrl: string; duration: number } | null {
  if (typeof document === 'undefined') return null;
  let source: { manifestUrl: string; duration: number } | null = null;
  findReactComponent<{ videoPlayer?: unknown }>((candidate) => {
    const player = candidate.memoizedProps?.videoPlayer;
    if (!hasMethods<PathPlayer>(player, pathPlayerMethods)) return false;
    try {
      if (!player.getHTMLVideoElement().isConnected) return false;
      const owner = findFiberParent<Record<string, unknown>>(
        candidate,
        (parent) => {
          const id = parent.memoizedProps?.playbackVideoId ?? parent.memoizedProps?.videoId;
          return typeof id === 'string' && id.length > 0;
        },
        60,
      );
      const ownerVideoId = owner?.memoizedProps?.playbackVideoId ?? owner?.memoizedProps?.videoId;
      if (typeof ownerVideoId !== 'string' || ownerVideoId.toLowerCase() !== videoId.toLowerCase()) return false;
      const duration = player.getDuration();
      if (!Number.isFinite(duration) || duration <= 0) return false;
      const manifestUrl = extractIvsManifestUrl(player.getPath());
      if (!manifestUrl) return false;
      source = { manifestUrl, duration };
      return true;
    } catch {
      return false;
    }
  }, getReactRoot(document));
  return source;
}

function trackFromCacheRecord(record: VodTranscriptCacheRecord): SubtitleTrack {
  const separator = record.trackId.indexOf(':', record.trackId.indexOf(':') + 1);
  const id = separator >= 0 ? record.trackId.slice(0, separator) : record.trackId;
  const name = (separator >= 0 ? record.trackId.slice(separator + 1) : '') || record.language || 'VOD';
  return {
    id,
    language: record.language,
    name,
    playlistUrl: '',
    isDefault: true,
    autoSelect: true,
  };
}

export type SharedTranscriptStatus = 'idle' | 'resolving' | 'loading' | 'ready' | 'unavailable' | 'error';

export interface VodTranscriptHubSnapshot {
  videoId: string;
  channelSlug: string;
  status: SharedTranscriptStatus;
  resolutionFailed?: boolean;
  activeTrack: SubtitleTrack | null;
  index: TranscriptIndex;
  loadedSegments: number;
  totalSegments: number;
  duration: number;
  done: boolean;
  error: string | null;
}

type Listener = () => void;

const MaxRetainedVideos = 6;

function createInitialSnapshot(channelSlug: string, videoId: string): VodTranscriptHubSnapshot {
  return {
    videoId,
    channelSlug,
    status: 'idle',
    activeTrack: null,
    index: EmptyTranscriptIndex,
    loadedSegments: 0,
    totalSegments: 0,
    duration: 0,
    done: false,
    error: null,
  };
}

const idleSnapshot = createInitialSnapshot('', '');
export const getIdleTranscriptSnapshot = (): VodTranscriptHubSnapshot => idleSnapshot;

class VodTranscriptEntry {
  snapshot: VodTranscriptHubSnapshot;
  private readonly listeners = new Set<Listener>();
  private controller: AbortController | null = null;
  private manifestUrl: string | null = null;
  private vodLanguage: string | null = null;
  private vodTitle = '';
  private activePlaylistUrl: string | null = null;

  constructor(channelSlug: string, videoId: string) {
    this.snapshot = createInitialSnapshot(channelSlug, videoId);
  }

  get hasListeners(): boolean {
    return this.listeners.size > 0;
  }

  readonly subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return (): void => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.pauseIfInFlight();
    };
  };

  readonly getSnapshot = (): VodTranscriptHubSnapshot => this.snapshot;

  private emit(patch: Partial<VodTranscriptHubSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((listener) => listener());
  }

  private pauseIfInFlight(): void {
    if (this.snapshot.done) return;
    if (this.snapshot.status !== 'resolving' && this.snapshot.status !== 'loading' && !this.controller) return;
    this.controller?.abort();
    this.controller = null;
    this.snapshot = {
      ...this.snapshot,
      status: 'idle',
    };
  }

  ensureLoaded(forceRetry = false): void {
    if (!forceRetry) {
      if (this.controller && (this.snapshot.status === 'resolving' || this.snapshot.status === 'loading')) return;
      if (this.snapshot.status === 'ready' && this.snapshot.done) return;
      if (this.snapshot.status === 'unavailable') return;
    }

    this.controller?.abort();
    const controller = new AbortController();
    this.controller = controller;

    const retry = forceRetry || this.snapshot.status === 'error';
    if (retry) this.activePlaylistUrl = null;

    this.runLoad(controller, retry).catch((error: unknown) => {
      if (this.controller !== controller || controller.signal.aborted) return;
      this.fail(controller, error instanceof Error ? error.message : 'Could not load VOD transcript.');
    });
  }

  private clearController(controller: AbortController): void {
    if (this.controller === controller) this.controller = null;
  }

  private fail(controller: AbortController, error: string, resolutionFailed = false): void {
    this.clearController(controller);
    this.emit({
      status: 'error',
      resolutionFailed,
      index: EmptyTranscriptIndex,
      done: false,
      error,
    });
  }

  private async resolveManifest(
    channelSlug: string,
    videoId: string,
    signal: AbortSignal,
    refresh: boolean,
  ): Promise<TranscriptSource | null> {
    const base = {
      duration: this.snapshot.duration,
      language: this.vodLanguage,
      title: this.vodTitle,
    };
    const pick = (
      source: (Pick<TranscriptSource, 'manifestUrl'> & Partial<TranscriptSource>) | null,
    ): TranscriptSource | null =>
      source
        ? {
            manifestUrl: source.manifestUrl,
            duration: source.duration && source.duration > 0 ? source.duration : base.duration,
            language: source.language ?? base.language,
            title: source.title || base.title,
          }
        : null;

    if (this.manifestUrl && !refresh) return { manifestUrl: this.manifestUrl, ...base };
    const intercepted = pick(vodPlayback.getByVideoId(videoId));
    if (intercepted && intercepted.manifestUrl !== this.manifestUrl) return intercepted;

    const fallback = (): TranscriptSource | null => {
      const latest = pick(vodPlayback.getByVideoId(videoId));
      if (latest && latest.manifestUrl !== this.manifestUrl) return latest;
      return (
        pick(readActivePlayerVodManifest(videoId)) ??
        (this.manifestUrl ? { manifestUrl: this.manifestUrl, ...base } : null)
      );
    };

    try {
      const resolved = pick(await resolveVodManifest(channelSlug, videoId, signal, refresh));
      if (signal.aborted || resolved) return resolved;
    } catch (error: unknown) {
      if (signal.aborted) throw error;
      const source = fallback();
      if (source) return source;
      throw error;
    }

    return fallback();
  }

  private async runLoad(controller: AbortController, forceRetry = false): Promise<void> {
    const { signal } = controller;
    const { videoId, channelSlug } = this.snapshot;

    this.emit({ status: 'resolving', resolutionFailed: false, done: false, error: null });

    if (!forceRetry) {
      const cached = await getCachedVodTranscriptByVideoId(videoId);
      if (signal.aborted) return;
      const index =
        cached && restoreCachedTranscript(cached, videoId, this.snapshot.duration, { channelSlug, title: '' });
      if (cached && index) {
        const activeTrack = trackFromCacheRecord(cached);
        this.clearController(controller);
        this.emit({
          status: 'ready',
          activeTrack,
          index,
          loadedSegments: index.cues.length,
          totalSegments: index.cues.length,
          duration: index.duration,
          done: true,
          error: null,
        });
        return;
      }
    }

    let source: TranscriptSource | null;
    try {
      source = await this.resolveManifest(channelSlug, videoId, signal, forceRetry);
      if (signal.aborted) return;
    } catch (error: unknown) {
      if (signal.aborted) return;
      this.fail(controller, error instanceof Error ? error.message : 'Could not resolve VOD manifest.', true);
      return;
    }

    if (!source) {
      this.fail(controller, 'Could not find this VOD manifest yet. Start playback or click Retry.', true);
      return;
    }

    this.manifestUrl = source.manifestUrl;
    this.vodLanguage = source.language;
    this.vodTitle = source.title;

    let tracks: SubtitleTrack[];
    try {
      tracks = await loadSubtitleTracks(source.manifestUrl, signal, forceRetry);
      if (signal.aborted) return;
    } catch (error: unknown) {
      if (signal.aborted) return;
      this.fail(controller, error instanceof Error ? error.message : 'Could not load VOD captions.');
      return;
    }

    const activeTrack = pickDefaultSubtitleTrack(tracks, source.language);
    if (!activeTrack) {
      this.clearController(controller);
      this.emit({
        status: 'unavailable',
        activeTrack: null,
        duration: source.duration,
        done: true,
        error: null,
      });
      return;
    }

    this.emit({ activeTrack, duration: source.duration });
    await this.loadSelectedTrack(activeTrack, controller, forceRetry);
  }

  private async loadSelectedTrack(track: SubtitleTrack, controller: AbortController, refresh: boolean): Promise<void> {
    const { signal } = controller;
    const switchedTrack = this.activePlaylistUrl !== track.playlistUrl;
    this.activePlaylistUrl = track.playlistUrl;
    this.emit({
      status: 'loading',
      activeTrack: track,
      index: EmptyTranscriptIndex,
      ...(switchedTrack ? { loadedSegments: 0, totalSegments: 0 } : {}),
      done: false,
      error: null,
    });

    try {
      await loadVodTranscript(
        this.snapshot.videoId,
        track,
        this.snapshot.duration,
        { channelSlug: this.snapshot.channelSlug, title: this.vodTitle },
        (progress) => {
          if (signal.aborted) return;
          this.emit({
            status: progress.done ? 'ready' : 'loading',
            index: progress.done ? progress.index : EmptyTranscriptIndex,
            loadedSegments: progress.loadedSegments,
            totalSegments: progress.totalSegments,
            duration: Math.max(this.snapshot.duration, progress.duration),
            done: progress.done,
            error: null,
          });
        },
        signal,
        refresh,
      );
      this.clearController(controller);
    } catch (error: unknown) {
      if (signal.aborted) return;
      this.fail(controller, error instanceof Error ? error.message : 'Could not load VOD transcript.');
    }
  }

  dispose(): void {
    this.controller?.abort();
    this.controller = null;
    this.listeners.clear();
  }
}

const entries = new Map<string, VodTranscriptEntry>();

export function getVodTranscriptEntry(channelSlug: string, videoId: string): VodTranscriptEntry {
  const key = videoId.toLowerCase();
  const existing = entries.get(key);
  if (existing) {
    entries.delete(key);
    entries.set(key, existing);
    return existing;
  }

  const created = new VodTranscriptEntry(channelSlug, videoId);
  entries.set(key, created);
  if (entries.size > MaxRetainedVideos) {
    for (const [candidateKey, candidate] of entries) {
      if (entries.size <= MaxRetainedVideos) break;
      if (candidateKey === key || candidate.hasListeners) continue;
      candidate.dispose();
      entries.delete(candidateKey);
    }
  }
  return created;
}
