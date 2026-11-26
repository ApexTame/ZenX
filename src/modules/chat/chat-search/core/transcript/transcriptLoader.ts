import { IncrementalTranscriptStore } from '~/modules/chat/chat-search/core/transcript/transcriptStore';
import { EmptyTranscriptIndex } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import type {
  SubtitleSegment,
  SubtitleTrack,
  TranscriptBrowseBlock,
  TranscriptLoadProgress,
} from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import {
  parseSubtitlePlaylist,
  parseSubtitleTracks,
  parseWebVttCues,
} from '~/modules/chat/chat-search/core/transcript/vttParser';

const MaxCachedTracks = 3;
const MaxCachedManifests = 8;
const MaxSegmentConcurrency = 16;
const ProgressThrottleMs = 180;

const masterTracksCache = new Map<string, SubtitleTrack[]>();
const trackCache = new Map<string, IncrementalTranscriptStore>();

export async function loadSubtitleTracks(manifestUrl: string, signal?: AbortSignal): Promise<SubtitleTrack[]> {
  const cached = masterTracksCache.get(manifestUrl);
  if (cached) return cached;

  const response = await fetch(manifestUrl, { signal });
  if (!response.ok) throw new Error(`Could not load the VOD manifest (${response.status}).`);

  const tracks = parseSubtitleTracks(await response.text(), manifestUrl);
  masterTracksCache.set(manifestUrl, tracks);
  if (masterTracksCache.size > MaxCachedManifests) {
    const oldest = masterTracksCache.keys().next().value;
    if (oldest) masterTracksCache.delete(oldest);
  }
  return tracks;
}

function getOrCreateTrackStore(playlistUrl: string, segments: SubtitleSegment[]): IncrementalTranscriptStore {
  const existing = trackCache.get(playlistUrl);
  if (existing) {
    trackCache.delete(playlistUrl);
    trackCache.set(playlistUrl, existing);
    return existing;
  }

  const store = new IncrementalTranscriptStore(segments);
  trackCache.set(playlistUrl, store);
  if (trackCache.size > MaxCachedTracks) {
    const oldest = trackCache.keys().next().value;
    if (oldest) trackCache.delete(oldest);
  }
  return store;
}

export async function loadVodTranscript(
  track: SubtitleTrack,
  onProgress: (progress: TranscriptLoadProgress) => void,
  signal: AbortSignal,
): Promise<void> {
  let store = trackCache.get(track.playlistUrl);

  if (!store) {
    const playlistResponse = await fetch(track.playlistUrl, { signal });
    if (!playlistResponse.ok) throw new Error(`Could not load captions playlist (${playlistResponse.status}).`);

    const segments = parseSubtitlePlaylist(await playlistResponse.text(), track.playlistUrl);
    store = getOrCreateTrackStore(track.playlistUrl, segments);
  }

  const totalSegments = store.segments.length;
  if (totalSegments === 0) {
    onProgress({ index: EmptyTranscriptIndex, loadedSegments: 0, totalSegments: 0, done: true });
    return;
  }

  const pending = store.segments.filter((segment) => !store.hasSegment(segment.index));
  if (pending.length === 0) {
    store.flushRemaining();
    onProgress({ index: store.getSnapshot(), loadedSegments: totalSegments, totalSegments, done: true });
    return;
  }

  if (store.loadedCount > 0) {
    store.flushContiguous();
    onProgress({ index: store.getSnapshot(), loadedSegments: store.loadedCount, totalSegments, done: false });
  }

  let nextCursor = 0;
  let lastEmitAt = performance.now();
  let failedSegments = 0;
  const activeStore = store;

  const emitProgress = (force = false): void => {
    const now = performance.now();
    if (!force && now - lastEmitAt < ProgressThrottleMs) return;
    lastEmitAt = now;
    onProgress({
      index: activeStore.getSnapshot(),
      loadedSegments: activeStore.loadedCount,
      totalSegments,
      done: false,
    });
  };

  const lanes = Math.min(MaxSegmentConcurrency, pending.length);
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      while (nextCursor < pending.length) {
        signal.throwIfAborted();
        const segment = pending[nextCursor++]!;

        try {
          const response = await fetch(segment.url, { signal });
          if (response.ok) {
            activeStore.setSegmentCues(segment.index, parseWebVttCues(await response.text(), segment));
          } else {
            failedSegments += 1;
            if (response.status === 404 || response.status === 410) activeStore.setSegmentCues(segment.index, []);
          }
        } catch (error: unknown) {
          if (signal.aborted) throw error;
          failedSegments += 1;
        }

        emitProgress();
      }
    }),
  );

  signal.throwIfAborted();
  if (activeStore.loadedCount === 0 && failedSegments > 0) {
    throw new Error('Could not fetch VOD caption segments.');
  }

  activeStore.flushRemaining();
  onProgress({ index: activeStore.getSnapshot(), loadedSegments: activeStore.loadedCount, totalSegments, done: true });
}

export function exportTranscriptAsText(blocks: TranscriptBrowseBlock[], formatTime: (seconds: number) => string): void {
  const content = blocks.map((block) => `[${formatTime(block.time)}] ${block.text}`).join('\n');
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'zenx-vod-transcript.txt';
  link.click();
  URL.revokeObjectURL(url);
}
