import { findFiberParent, findReactComponent, getReactRoot } from '~/composables/UseReactHook';
import { hasMethods } from '~/composables/usePlayerHost';
import { getCachedVodTranscriptByVideoId } from '~/db/vodTranscripts';
import type { VodTranscriptCacheRecord } from '~/db/vodTranscripts';
import { resolveVodManifest } from '~/lib/Kick/getVideo';
import { loadSubtitleTracks, loadVodTranscript } from '~/modules/chat/chat-search/core/transcript/transcriptLoader';
import { buildTranscriptIndexFromCues } from '~/modules/chat/chat-search/core/transcript/transcriptStore';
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
  let activePlayer: PathPlayer | null = null;
  const fiber = findReactComponent<{ videoPlayer?: unknown }>((candidate) => {
    const player = candidate.memoizedProps?.videoPlayer;
    if (!hasMethods<PathPlayer>(player, pathPlayerMethods)) return false;
    try {
      if (!player.getHTMLVideoElement().isConnected) return false;
      activePlayer = player;
      return true;
    } catch {
      return false;
    }
  }, getReactRoot(document));
  if (!fiber || !activePlayer) return null;

  const owner = findFiberParent<Record<string, unknown>>(
    fiber,
    (candidate) => {
      const id = candidate.memoizedProps?.playbackVideoId ?? candidate.memoizedProps?.videoId;
      return typeof id === 'string' && id.length > 0;
    },
    60,
  );
  const ownerVideoId = owner?.memoizedProps?.playbackVideoId ?? owner?.memoizedProps?.videoId;
  if (typeof ownerVideoId !== 'string' || ownerVideoId.toLowerCase() !== videoId.toLowerCase()) {
    return null;
  }

  try {
    const player: PathPlayer = activePlayer;
    const duration = player.getDuration();
    if (!Number.isFinite(duration) || duration <= 0) return null;
    const manifestUrl = extractIvsManifestUrl(player.getPath());
    return manifestUrl ? { manifestUrl, duration } : null;
  } catch {
    return null;
  }
}

function trackFromCacheRecord(record: VodTranscriptCacheRecord): SubtitleTrack {
  const separator = record.trackId.indexOf(':');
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
  activeTrack: SubtitleTrack | null;
  index: TranscriptIndex;
  loadedSegments: number;
  totalSegments: number;
  duration: number;
  done: boolean;
  error: string | null;
}

type Listener = () => void;

interface TranscriptSource {
  manifestUrl: string;
  duration: number;
  language: string | null;
  title: string;
}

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

    if (forceRetry) {
      this.manifestUrl = null;
      this.activePlaylistUrl = null;
    }

    this.runLoad(controller, forceRetry).catch(() => undefined);
  }

  private clearController(controller: AbortController): void {
    if (this.controller === controller) this.controller = null;
  }

  private fail(controller: AbortController, error: string): void {
    this.clearController(controller);
    this.emit({
      status: 'error',
      index: EmptyTranscriptIndex,
      done: false,
      error,
    });
  }

  private async resolveManifest(
    channelSlug: string,
    videoId: string,
    signal: AbortSignal,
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

    if (this.manifestUrl) return { manifestUrl: this.manifestUrl, ...base };
    const intercepted = pick(vodPlayback.getByVideoId(videoId));
    if (intercepted) return intercepted;

    try {
      const resolved = pick(await resolveVodManifest(channelSlug, videoId, signal));
      if (signal.aborted || resolved) return resolved;
    } catch (error: unknown) {
      if (signal.aborted) throw error;
      const fallback = pick(vodPlayback.getByVideoId(videoId)) ?? pick(readActivePlayerVodManifest(videoId));
      if (fallback) return fallback;
      throw error;
    }

    return pick(vodPlayback.getByVideoId(videoId)) ?? pick(readActivePlayerVodManifest(videoId));
  }

  private async runLoad(controller: AbortController, forceRetry = false): Promise<void> {
    const { signal } = controller;
    const { videoId, channelSlug } = this.snapshot;

    this.emit({ status: 'resolving', error: null });

    if (!forceRetry) {
      const cached = await getCachedVodTranscriptByVideoId(videoId);
      if (signal.aborted) return;
      if (cached && cached.cues.length > 0) {
        const duration = Math.max(this.snapshot.duration, cached.duration);
        const index = buildTranscriptIndexFromCues(cached.cues, duration, { channelSlug, title: cached.title });
        this.clearController(controller);
        this.emit({
          status: 'ready',
          activeTrack: trackFromCacheRecord(cached),
          index,
          loadedSegments: index.cues.length,
          totalSegments: index.cues.length,
          duration,
          done: true,
          error: null,
        });
        return;
      }
    }

    let source: TranscriptSource | null;
    try {
      source = await this.resolveManifest(channelSlug, videoId, signal);
      if (signal.aborted) return;
    } catch (error: unknown) {
      if (signal.aborted) return;
      this.fail(controller, error instanceof Error ? error.message : 'Could not resolve VOD manifest.');
      return;
    }

    if (!source) {
      this.fail(controller, 'Could not find this VOD manifest yet. Start playback or click Retry.');
      return;
    }

    this.manifestUrl = source.manifestUrl;
    this.vodLanguage = source.language;
    this.vodTitle = source.title;

    let tracks: SubtitleTrack[];
    try {
      tracks = await loadSubtitleTracks(source.manifestUrl, signal);
      if (signal.aborted) return;
    } catch (error: unknown) {
      if (signal.aborted) return;
      this.fail(controller, error instanceof Error ? error.message : 'Could not load VOD captions.');
      return;
    }

    if (!tracks.length) {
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

    const activeTrack = pickDefaultSubtitleTrack(tracks, source.language) ?? tracks[0]!;

    this.emit({ activeTrack, duration: source.duration });
    await this.loadSelectedTrack(activeTrack, controller);
  }

  private async loadSelectedTrack(track: SubtitleTrack, controller: AbortController): Promise<void> {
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
