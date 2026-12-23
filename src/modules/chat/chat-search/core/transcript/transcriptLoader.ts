import { getCachedVodTranscript, saveCachedVodTranscript } from '~/db/vodTranscripts';
import type { StreamNames } from '~/modules/chat/chat-search/core/transcript/chapterTopics';
import {
  buildTranscriptIndexFromCues,
  IncrementalTranscriptStore,
} from '~/modules/chat/chat-search/core/transcript/transcriptStore';
import { EmptyTranscriptIndex } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import type {
  SubtitleSegment,
  SubtitleTrack,
  TranscriptLine,
  TranscriptLoadProgress,
  TranscriptSection,
} from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import {
  parseSubtitlePlaylist,
  parseSubtitleTracks,
  parseWebVttCues,
} from '~/modules/chat/chat-search/core/transcript/vttParser';

const MaxCachedTracks = 4;
const MaxCachedManifests = 12;
const MaxSegmentConcurrency = 48;
const MaxSegmentRetries = 2;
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

function getOrCreateTrackStore(
  playlistUrl: string,
  segments: SubtitleSegment[],
  duration: number,
  names: StreamNames,
): IncrementalTranscriptStore {
  const existing = trackCache.get(playlistUrl);
  if (existing) {
    trackCache.delete(playlistUrl);
    trackCache.set(playlistUrl, existing);
    return existing;
  }

  const store = new IncrementalTranscriptStore(segments, duration, names);
  trackCache.set(playlistUrl, store);
  if (trackCache.size > MaxCachedTracks) {
    const oldest = trackCache.keys().next().value;
    if (oldest) trackCache.delete(oldest);
  }
  return store;
}

async function fetchVttSegmentWithRetry(url: string, signal: AbortSignal): Promise<string | null> {
  for (let attempt = 0; attempt <= MaxSegmentRetries; attempt += 1) {
    signal.throwIfAborted();
    try {
      const response = await fetch(url, { signal });
      // Only treat confirmed missing/empty segments as empty; 403/5xx remain retryable errors.
      if (response.status === 204 || response.status === 404 || response.status === 410) return '';
      if (response.ok) return await response.text();
      if (attempt >= MaxSegmentRetries) return null;
    } catch (error: unknown) {
      if (signal.aborted) throw error;
      if (attempt >= MaxSegmentRetries) return null;
    }

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => {
          signal.removeEventListener('abort', onAbort);
          resolve();
        },
        300 * (attempt + 1),
      );
      const onAbort = (): void => {
        clearTimeout(timer);
        reject(signal.reason);
      };
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  return null;
}

export async function loadVodTranscript(
  videoId: string,
  track: SubtitleTrack,
  knownDuration: number,
  names: StreamNames,
  onProgress: (progress: TranscriptLoadProgress) => void,
  signal: AbortSignal,
): Promise<void> {
  const cacheTrackId = `${track.id}:${track.name}`;
  const cached = await getCachedVodTranscript(videoId, cacheTrackId);
  signal.throwIfAborted();
  if (cached && cached.cues.length > 0) {
    const duration = Math.max(knownDuration, cached.duration);
    const index = buildTranscriptIndexFromCues(cached.cues, duration, { ...names, title: names.title || cached.title });
    onProgress({
      index,
      loadedSegments: index.cues.length,
      totalSegments: index.cues.length,
      duration,
      done: true,
    });
    return;
  }

  let store = trackCache.get(track.playlistUrl);

  if (!store) {
    const playlistResponse = await fetch(track.playlistUrl, { signal });
    if (!playlistResponse.ok) throw new Error(`Could not load captions playlist (${playlistResponse.status}).`);

    const parsed = parseSubtitlePlaylist(await playlistResponse.text(), track.playlistUrl);
    const duration = Math.max(knownDuration, parsed.totalSeconds);
    store = getOrCreateTrackStore(track.playlistUrl, parsed.segments, duration, names);
  }

  const totalSegments = store.segments.length;
  if (totalSegments === 0) {
    onProgress({
      index: EmptyTranscriptIndex,
      loadedSegments: 0,
      totalSegments: 0,
      duration: Math.max(knownDuration, store.duration),
      done: true,
    });
    return;
  }

  const pending = store.segments.filter((segment) => !store.hasSegment(segment.index));
  if (pending.length === 0) {
    const finalIndex = store.getSnapshot();
    onProgress({
      index: finalIndex,
      loadedSegments: totalSegments,
      totalSegments,
      duration: finalIndex.duration,
      done: true,
    });
    return;
  }

  let nextCursor = 0;
  let lastEmitAt = 0;
  let failedSegments = 0;
  const activeStore = store;

  const emitProgress = (force = false): void => {
    const now = performance.now();
    if (!force && now - lastEmitAt < ProgressThrottleMs) return;
    lastEmitAt = now;
    onProgress({
      index: EmptyTranscriptIndex,
      loadedSegments: activeStore.loadedCount,
      totalSegments,
      duration: Math.max(knownDuration, activeStore.duration),
      done: false,
    });
  };

  emitProgress(true);

  const lanes = Math.min(MaxSegmentConcurrency, pending.length);
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      while (nextCursor < pending.length) {
        signal.throwIfAborted();
        const segment = pending[nextCursor++]!;

        const text = await fetchVttSegmentWithRetry(segment.url, signal);
        if (text === null) {
          failedSegments += 1;
        } else {
          activeStore.setSegmentCues(segment.index, text ? parseWebVttCues(text, segment) : []);
        }

        emitProgress();
      }
    }),
  );

  signal.throwIfAborted();
  if (activeStore.loadedCount === 0 && failedSegments > 0) {
    throw new Error('Could not fetch VOD caption segments.');
  }

  const isComplete = failedSegments === 0 && activeStore.loadedCount === totalSegments;
  if (!isComplete) {
    // Keep fetched segments in memory for retry, and wait for a complete fetch before publishing chapters or lines.
    onProgress({
      index: EmptyTranscriptIndex,
      loadedSegments: activeStore.loadedCount,
      totalSegments,
      duration: Math.max(knownDuration, activeStore.duration),
      done: false,
    });
    throw new Error(
      `Could not load ${failedSegments.toLocaleString()} caption ${failedSegments === 1 ? 'segment' : 'segments'} (${activeStore.loadedCount.toLocaleString()} / ${totalSegments.toLocaleString()} loaded). Click Retry to load the rest.`,
    );
  }

  const finalIndex = activeStore.getSnapshot();
  if (finalIndex.cues.length > 0) {
    saveCachedVodTranscript({
      videoId,
      trackId: cacheTrackId,
      language: track.language,
      title: names.title,
      duration: finalIndex.duration,
      cues: finalIndex.cues,
    }).catch(() => undefined);
  }

  onProgress({
    index: finalIndex,
    loadedSegments: activeStore.loadedCount,
    totalSegments,
    duration: finalIndex.duration,
    done: true,
  });
}

export function exportTranscriptAsText(
  lines: TranscriptLine[],
  sections: TranscriptSection[],
  formatTime: (seconds: number) => string,
): void {
  const sectionStarts = new Map<number, TranscriptSection>();
  for (const section of sections) sectionStarts.set(section.firstLine, section);

  const output: string[] = [];
  for (const line of lines) {
    const section = sectionStarts.get(line.id);
    if (section) {
      if (output.length > 0) output.push('');
      const tag = section.kind === 'lyrics' ? ' [Lyrics]' : '';
      output.push(`=== [${formatTime(section.start)}] ${section.title}${tag} ===`);
    }
    output.push(`[${formatTime(line.start)}] ${line.text}`);
  }

  const url = URL.createObjectURL(new Blob([output.join('\n')], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'zenx-vod-transcript.txt';
  link.click();
  URL.revokeObjectURL(url);
}
