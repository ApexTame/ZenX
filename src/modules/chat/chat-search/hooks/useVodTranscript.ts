import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { getKickRoute } from '~/common/kickRoute';
import { formatSearchTime } from '~/modules/chat/chat-search/core/searchTime';
import {
  exportTranscriptAsText,
  loadSubtitleTracks,
  loadVodTranscript,
} from '~/modules/chat/chat-search/core/transcript/transcriptLoader';
import { searchTranscript } from '~/modules/chat/chat-search/core/transcript/transcriptSearch';
import { EmptyTranscriptIndex } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import type { SubtitleTrack, TranscriptIndex } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import { pickDefaultSubtitleTrack } from '~/modules/chat/chat-search/core/transcript/vttParser';
import { vodPlayback } from '~/store/vodPlayback';

export type TranscriptStatus = 'idle' | 'waiting' | 'loading' | 'ready' | 'unavailable' | 'error';

interface ManifestTracksState {
  manifestUrl: string | null;
  tracks: SubtitleTrack[];
  unavailable: boolean;
  error: string | null;
}

interface TrackLoadState {
  playlistUrl: string | null;
  index: TranscriptIndex;
  loadedSegments: number;
  totalSegments: number;
  done: boolean;
  error: string | null;
}

const EmptyManifestState: ManifestTracksState = {
  manifestUrl: null,
  tracks: [],
  unavailable: false,
  error: null,
};

const EmptyTrackState: TrackLoadState = {
  playlistUrl: null,
  index: EmptyTranscriptIndex,
  loadedSegments: 0,
  totalSegments: 0,
  done: false,
  error: null,
};

export function useVodTranscript(active: boolean, isVod: boolean, pageDocument: Document) {
  const playback = useSyncExternalStore(vodPlayback.subscribe, vodPlayback.getSnapshot, vodPlayback.getSnapshot);
  const [query, setQuery] = useState('');
  const [newestFirst, setNewestFirst] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [preferredTrackId, setPreferredTrackId] = useState('');
  const [manifestState, setManifestState] = useState<ManifestTracksState>(EmptyManifestState);
  const [trackState, setTrackState] = useState<TrackLoadState>(EmptyTrackState);

  const route = getKickRoute(pageDocument.location.pathname, pageDocument.location.search);
  const currentPlayback = isVod && route.kind === 'vod' && playback?.videoId === route.videoId ? playback : null;
  const manifestUrl = currentPlayback?.manifestUrl ?? null;

  // Step 1: Discover available subtitle tracks when the transcript tab is active on a VOD.
  useEffect(() => {
    if (!active || !isVod || !manifestUrl) return;

    const controller = new AbortController();
    loadSubtitleTracks(manifestUrl, controller.signal)
      .then((tracks) => {
        if (controller.signal.aborted) return;
        setManifestState({
          manifestUrl,
          tracks,
          unavailable: tracks.length === 0,
          error: null,
        });
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setManifestState({
          manifestUrl,
          tracks: [],
          unavailable: false,
          error: reason instanceof Error ? reason.message : 'Could not load VOD captions.',
        });
      });

    return (): void => controller.abort();
  }, [active, isVod, manifestUrl, retryCount]);

  const currentManifest = manifestState.manifestUrl === manifestUrl ? manifestState : EmptyManifestState;
  const tracks = currentManifest.tracks;

  const activeTrack = useMemo(() => {
    if (!tracks.length) return null;
    return tracks.find((track) => track.id === preferredTrackId) ?? pickDefaultSubtitleTrack(tracks) ?? tracks[0]!;
  }, [preferredTrackId, tracks]);

  const activePlaylistUrl = activeTrack?.playlistUrl ?? null;

  // Step 2: Progressively load and index VTT segments for the chosen subtitle language track.
  useEffect(() => {
    if (!active || !isVod || !activeTrack) return;

    const controller = new AbortController();
    const playlistUrl = activeTrack.playlistUrl;

    loadVodTranscript(
      activeTrack,
      (progress) => {
        if (controller.signal.aborted) return;
        setTrackState({
          playlistUrl,
          index: progress.index,
          loadedSegments: progress.loadedSegments,
          totalSegments: progress.totalSegments,
          done: progress.done,
          error: null,
        });
      },
      controller.signal,
    ).catch((reason: unknown) => {
      if (controller.signal.aborted) return;
      setTrackState((current) => ({
        playlistUrl,
        index: current.playlistUrl === playlistUrl ? current.index : EmptyTranscriptIndex,
        loadedSegments: current.playlistUrl === playlistUrl ? current.loadedSegments : 0,
        totalSegments: current.playlistUrl === playlistUrl ? current.totalSegments : 0,
        done: true,
        error: reason instanceof Error ? reason.message : 'Could not load VOD transcript.',
      }));
    });

    return (): void => controller.abort();
  }, [active, activeTrack, isVod, retryCount]);

  const currentTrackState =
    activePlaylistUrl && trackState.playlistUrl === activePlaylistUrl ? trackState : EmptyTrackState;

  const error = currentManifest.error ?? currentTrackState.error;
  const indexing = Boolean(active && isVod && activeTrack && !currentTrackState.done && !error);

  let status: TranscriptStatus = 'idle';
  if (active && isVod) {
    if (!manifestUrl) {
      status = 'waiting';
    } else if (currentManifest.error) {
      status = 'error';
    } else if (currentManifest.unavailable) {
      status = 'unavailable';
    } else if (currentTrackState.error && currentTrackState.index.chunks.length === 0) {
      status = 'error';
    } else if (currentTrackState.done || currentTrackState.index.chunks.length > 0) {
      status = 'ready';
    } else {
      status = 'loading';
    }
  }

  const searchResult = useMemo(
    () => searchTranscript(currentTrackState.index, query, newestFirst),
    [currentTrackState.index, newestFirst, query],
  );

  const selectTrack = useCallback((trackId: string): void => {
    setPreferredTrackId(trackId);
  }, []);

  const retry = useCallback((): void => {
    setManifestState(EmptyManifestState);
    setTrackState(EmptyTrackState);
    setRetryCount((count) => count + 1);
  }, []);

  const exportTranscript = useCallback((): void => {
    if (!currentTrackState.index.browseBlocks.length) return;
    exportTranscriptAsText(currentTrackState.index.browseBlocks, formatSearchTime);
  }, [currentTrackState.index.browseBlocks]);

  const progress =
    currentTrackState.totalSegments > 0
      ? Math.min(1, currentTrackState.loadedSegments / currentTrackState.totalSegments)
      : 0;

  return {
    status,
    tracks,
    selectedTrackId: activeTrack?.id ?? '',
    activeTrack,
    chunkCount: currentTrackState.index.browseBlocks.length,
    loadedSegments: currentTrackState.loadedSegments,
    totalSegments: currentTrackState.totalSegments,
    progress,
    indexing,
    error,
    query,
    newestFirst,
    matches: searchResult.matches,
    matchMode: searchResult.mode,
    canExport: isVod && currentTrackState.index.browseBlocks.length > 0,
    setQuery,
    setNewestFirst,
    selectTrack,
    retry,
    exportTranscript,
  };
}

export type VodTranscriptState = ReturnType<typeof useVodTranscript>;
