import { resolveVodManifest } from '~/lib/Kick/getVideo';
import { loadSubtitleTracks, loadVodTranscript } from '~/modules/chat/chat-search/core/transcript/transcriptLoader';
import { EmptyTranscriptIndex } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import type { SubtitleTrack, TranscriptIndex } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import { pickDefaultSubtitleTrack } from '~/modules/chat/chat-search/core/transcript/vttParser';
import { vodPlayback } from '~/store/vodPlayback';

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
  fromCache: boolean;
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
    fromCache: false,
    error: null,
  };
}

class VodTranscriptEntry {
  snapshot: VodTranscriptHubSnapshot;
  private readonly listeners = new Set<Listener>();
  private controller: AbortController | null = null;
  private manifestUrl: string | null = null;
  private vodLanguage: string | null = null;
  private activePlaylistUrl: string | null = null;

  constructor(channelSlug: string, videoId: string) {
    this.snapshot = createInitialSnapshot(channelSlug, videoId);
  }

  get hasListeners(): boolean {
    return this.listeners.size > 0;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return (): void => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.pauseIfInFlight();
    };
  }

  getSnapshot(): VodTranscriptHubSnapshot {
    return this.snapshot;
  }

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
      status: this.snapshot.index.lines.length > 0 ? 'ready' : 'idle',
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

    this.runLoad(controller).catch(() => undefined);
  }

  private clearController(controller: AbortController): void {
    if (this.controller === controller) this.controller = null;
  }

  private async runLoad(controller: AbortController): Promise<void> {
    const { signal } = controller;
    const { videoId, channelSlug } = this.snapshot;

    this.emit({ status: 'resolving', error: null });

    let manifestUrl = this.manifestUrl;
    let duration = this.snapshot.duration;
    let language = this.vodLanguage;

    const intercepted = vodPlayback.getByVideoId(videoId);
    if (intercepted) {
      manifestUrl = intercepted.manifestUrl;
      if (intercepted.duration > 0) duration = intercepted.duration;
      if (intercepted.language) language = intercepted.language;
    }

    if (!manifestUrl) {
      try {
        const resolved = await resolveVodManifest(channelSlug, videoId, signal);
        if (signal.aborted) return;
        if (resolved) {
          manifestUrl = resolved.manifestUrl;
          if (resolved.duration > 0) duration = resolved.duration;
          if (resolved.language) language = resolved.language;
        }
      } catch (error: unknown) {
        if (signal.aborted) return;
        const late = vodPlayback.getByVideoId(videoId);
        if (late) {
          manifestUrl = late.manifestUrl;
          if (late.duration > 0) duration = late.duration;
          if (late.language) language = late.language;
        } else {
          this.clearController(controller);
          this.emit({
            status: 'error',
            error: error instanceof Error ? error.message : 'Could not resolve VOD manifest.',
          });
          return;
        }
      }
    }

    if (!manifestUrl) {
      this.clearController(controller);
      this.emit({
        status: 'error',
        error: 'Could not find this VOD manifest yet. Start playback or click Retry.',
      });
      return;
    }

    this.manifestUrl = manifestUrl;
    this.vodLanguage = language;

    let tracks: SubtitleTrack[];
    try {
      tracks = await loadSubtitleTracks(manifestUrl, signal);
      if (signal.aborted) return;
    } catch (error: unknown) {
      if (signal.aborted) return;
      this.clearController(controller);
      this.emit({
        status: 'error',
        error: error instanceof Error ? error.message : 'Could not load VOD captions.',
      });
      return;
    }

    if (!tracks.length) {
      this.clearController(controller);
      this.emit({
        status: 'unavailable',
        activeTrack: null,
        duration,
        done: true,
        error: null,
      });
      return;
    }

    const activeTrack = pickDefaultSubtitleTrack(tracks, language) ?? tracks[0]!;

    this.emit({ activeTrack, duration });
    await this.loadSelectedTrack(activeTrack, controller);
  }

  private async loadSelectedTrack(track: SubtitleTrack, controller: AbortController): Promise<void> {
    const { signal } = controller;
    const switchedTrack = this.activePlaylistUrl !== track.playlistUrl;
    this.activePlaylistUrl = track.playlistUrl;
    this.emit({
      status: switchedTrack || this.snapshot.index.lines.length === 0 ? 'loading' : 'ready',
      activeTrack: track,
      ...(switchedTrack ? { index: EmptyTranscriptIndex, loadedSegments: 0, totalSegments: 0 } : {}),
      done: false,
      fromCache: false,
      error: null,
    });

    try {
      await loadVodTranscript(
        this.snapshot.videoId,
        track,
        this.snapshot.duration,
        (progress) => {
          if (signal.aborted) return;
          this.emit({
            status: progress.done || progress.index.lines.length > 0 ? 'ready' : 'loading',
            index: progress.index,
            loadedSegments: progress.loadedSegments,
            totalSegments: progress.totalSegments,
            duration: Math.max(this.snapshot.duration, progress.duration),
            done: progress.done,
            fromCache: Boolean(progress.fromCache),
            error: null,
          });
        },
        signal,
      );
      this.clearController(controller);
    } catch (error: unknown) {
      if (signal.aborted) return;
      this.clearController(controller);
      this.emit({
        status: this.snapshot.index.lines.length > 0 ? 'ready' : 'error',
        done: false,
        error: error instanceof Error ? error.message : 'Could not load VOD transcript.',
      });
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
