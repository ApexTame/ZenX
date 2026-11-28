import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { getKickRoute } from '~/common/kickRoute';
import { formatSearchTime } from '~/modules/chat/chat-search/core/searchTime';
import { findSectionAtTime } from '~/modules/chat/chat-search/core/transcript/sectionDetector';
import { exportTranscriptAsText } from '~/modules/chat/chat-search/core/transcript/transcriptLoader';
import { searchTranscript } from '~/modules/chat/chat-search/core/transcript/transcriptSearch';
import { EmptyTranscriptIndex } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import { getVodTranscriptEntry } from '~/modules/chat/chat-search/core/transcript/vodTranscriptHub';
import type { VodTranscriptHubSnapshot } from '~/modules/chat/chat-search/core/transcript/vodTranscriptHub';
import { normalizeTranscriptText } from '~/modules/chat/chat-search/core/transcript/vttParser';
import { vodPlayback } from '~/store/vodPlayback';

export type TranscriptStatus = 'idle' | 'loading' | 'ready' | 'unavailable' | 'error';
export type TranscriptBrowseView = 'sections' | 'transcript';

const IdleHubSnapshot: VodTranscriptHubSnapshot = {
  videoId: '',
  channelSlug: '',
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

const noopSubscribe = (): (() => void) => (): void => undefined;
const getIdleSnapshot = (): VodTranscriptHubSnapshot => IdleHubSnapshot;

export function useVodTranscript(active: boolean, isVod: boolean, pageDocument: Document) {
  const playback = useSyncExternalStore(vodPlayback.subscribe, vodPlayback.getSnapshot, vodPlayback.getSnapshot);
  const [query, setQueryState] = useState('');
  const [newestFirst, setNewestFirst] = useState(false);
  const [preferredView, setPreferredView] = useState<TranscriptBrowseView>('sections');
  const [searchViewState, setSearchViewState] = useState<{ query: string; view: TranscriptBrowseView }>({
    query: '',
    view: 'transcript',
  });
  const retriedPlaybackKeyRef = useRef<string | null>(null);

  const route = getKickRoute(pageDocument.location.pathname, pageDocument.location.search);
  const vodRoute = isVod && route.kind === 'vod' ? route : null;

  const entry = useMemo(
    () => (vodRoute ? getVodTranscriptEntry(vodRoute.channelSlug, vodRoute.videoId) : null),
    [vodRoute],
  );

  const hubSnapshot = useSyncExternalStore(
    entry ? (listener) => entry.subscribe(listener) : noopSubscribe,
    entry ? () => entry.getSnapshot() : getIdleSnapshot,
    getIdleSnapshot,
  );

  useEffect(() => {
    if (!active || !entry) return;
    entry.ensureLoaded();
  }, [active, entry]);

  // Retry once when new matching playback metadata arrives after an initial resolution failure.
  useEffect(() => {
    if (!active || !entry || !vodRoute || !playback) return;
    if (playback.videoId.toLowerCase() !== vodRoute.videoId.toLowerCase()) return;
    const playbackKey = `${playback.videoId.toLowerCase()}:${playback.manifestUrl}`;
    if (retriedPlaybackKeyRef.current === playbackKey) return;
    if (hubSnapshot.status === 'error' && hubSnapshot.index.lines.length === 0) {
      retriedPlaybackKeyRef.current = playbackKey;
      entry.ensureLoaded(true);
    }
  }, [active, entry, hubSnapshot.index.lines.length, hubSnapshot.status, playback, vodRoute]);

  const searchResult = useMemo(
    () => searchTranscript(hubSnapshot.index, query, newestFirst),
    [hubSnapshot.index, newestFirst, query],
  );

  const sections = hubSnapshot.index.sections;
  const hasQuery = Boolean(query.trim());

  // When searching, compute which sections match (by spoken hits, title, or keywords) and per-section hit counts.
  const { visibleSections, sectionHitCounts } = useMemo(() => {
    const hitCounts = new Map<string, number>();
    if (!hasQuery || !sections.length) {
      return { visibleSections: sections, sectionHitCounts: hitCounts };
    }

    for (const match of searchResult.matches) {
      const owner = findSectionAtTime(sections, match.time);
      if (owner) hitCounts.set(owner.id, (hitCounts.get(owner.id) ?? 0) + 1);
    }

    const normQuery = normalizeTranscriptText(query);
    const filtered = sections.filter((section) => {
      if ((hitCounts.get(section.id) ?? 0) > 0) return true;
      if (!normQuery) return false;
      if (normalizeTranscriptText(section.title).includes(normQuery)) return true;
      return section.keywords.some((keyword) => normalizeTranscriptText(keyword).includes(normQuery));
    });

    return { visibleSections: filtered, sectionHitCounts: hitCounts };
  }, [hasQuery, query, searchResult.matches, sections]);

  const setQuery = useCallback((nextQuery: string): void => {
    setQueryState(nextQuery);
    if (nextQuery.trim()) {
      setSearchViewState({ query: nextQuery, view: 'transcript' });
    }
  }, []);

  const setViewMode = useCallback(
    (mode: TranscriptBrowseView): void => {
      if (hasQuery) {
        setSearchViewState({ query, view: mode });
      } else {
        setPreferredView(mode);
      }
    },
    [hasQuery, query],
  );

  const activeSearchView = searchViewState.query === query ? searchViewState.view : 'transcript';
  const effectiveView: TranscriptBrowseView = hasQuery
    ? sections.length > 0 && activeSearchView === 'sections'
      ? 'sections'
      : 'transcript'
    : sections.length > 0 && preferredView === 'sections'
      ? 'sections'
      : 'transcript';

  const retry = useCallback((): void => {
    entry?.ensureLoaded(true);
  }, [entry]);

  const exportTranscript = useCallback((): void => {
    if (!hubSnapshot.index.lines.length) return;
    exportTranscriptAsText(hubSnapshot.index.lines, hubSnapshot.index.sections, formatSearchTime);
  }, [hubSnapshot.index.lines, hubSnapshot.index.sections]);

  let status: TranscriptStatus = 'idle';
  if (active && vodRoute) {
    if (hubSnapshot.status === 'resolving' || hubSnapshot.status === 'loading') {
      status = hubSnapshot.index.lines.length > 0 ? 'ready' : 'loading';
    } else if (hubSnapshot.status === 'unavailable') {
      status = 'unavailable';
    } else if (hubSnapshot.status === 'error') {
      status = hubSnapshot.index.lines.length > 0 ? 'ready' : 'error';
    } else if (hubSnapshot.status === 'ready') {
      status = 'ready';
    } else {
      status = 'loading';
    }
  }

  const indexing = Boolean(
    active &&
    vodRoute &&
    (hubSnapshot.status === 'resolving' || (hubSnapshot.activeTrack && !hubSnapshot.done && !hubSnapshot.error)),
  );

  const progress =
    hubSnapshot.totalSegments > 0 ? Math.min(1, hubSnapshot.loadedSegments / hubSnapshot.totalSegments) : 0;

  return {
    status,
    activeTrack: hubSnapshot.activeTrack,
    chunkCount: hubSnapshot.index.lines.length,
    lines: hubSnapshot.index.lines,
    sections,
    visibleSections,
    sectionHitCounts,
    viewMode: effectiveView,
    loadedSegments: hubSnapshot.loadedSegments,
    totalSegments: hubSnapshot.totalSegments,
    progress,
    indexing,
    fromCache: hubSnapshot.fromCache,
    error: hubSnapshot.error,
    query,
    newestFirst,
    matches: searchResult.matches,
    exactCount: searchResult.exactCount,
    fuzzyCount: searchResult.fuzzyCount,
    matchMode: searchResult.mode,
    canExport: Boolean(vodRoute && hubSnapshot.index.lines.length > 0),
    setQuery,
    setNewestFirst,
    setViewMode,
    retry,
    exportTranscript,
  };
}

export type VodTranscriptState = ReturnType<typeof useVodTranscript>;
