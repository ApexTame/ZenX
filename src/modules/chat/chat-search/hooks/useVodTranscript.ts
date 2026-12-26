import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { getKickRoute } from '~/common/kickRoute';
import { formatSearchTime } from '~/modules/chat/chat-search/core/searchTime';
import { findSectionAtTime } from '~/modules/chat/chat-search/core/transcript/chapters';
import { exportTranscriptAsText } from '~/modules/chat/chat-search/core/transcript/transcriptLoader';
import { searchTranscript } from '~/modules/chat/chat-search/core/transcript/transcriptSearch';
import { EmptyTranscriptIndex } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import { getVodTranscriptEntry } from '~/modules/chat/chat-search/core/transcript/vodTranscriptHub';
import type { VodTranscriptHubSnapshot } from '~/modules/chat/chat-search/core/transcript/vodTranscriptHub';
import { normalizeTranscriptText } from '~/modules/chat/chat-search/core/transcript/transcriptText';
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
  const attemptedManifest = useRef<string | null>(null);

  const route = getKickRoute(pageDocument.location.pathname, pageDocument.location.search);
  const vodChannelSlug = isVod && route.kind === 'vod' ? route.channelSlug : '';
  const vodVideoId = isVod && route.kind === 'vod' ? route.videoId : '';
  const hasVodRoute = Boolean(vodVideoId);

  const entry = useMemo(
    () => (hasVodRoute ? getVodTranscriptEntry(vodChannelSlug, vodVideoId) : null),
    [hasVodRoute, vodChannelSlug, vodVideoId],
  );

  const hubSnapshot = useSyncExternalStore(
    entry ? entry.subscribe : noopSubscribe,
    entry ? entry.getSnapshot : getIdleSnapshot,
    getIdleSnapshot,
  );

  useEffect(() => {
    if (!active || !entry) return;
    attemptedManifest.current = vodPlayback.getByVideoId(vodVideoId)?.manifestUrl ?? null;
    entry.ensureLoaded();
  }, [active, entry, vodVideoId]);

  // Retry once when new matching playback metadata arrives after an initial resolution failure.
  useEffect(() => {
    if (!active || !entry || !playback || hubSnapshot.status !== 'error' || !hubSnapshot.resolutionFailed) return;
    if (playback.videoId.toLowerCase() !== vodVideoId.toLowerCase()) return;
    if (attemptedManifest.current === playback.manifestUrl || entry.getSnapshot().status !== 'error') return;
    attemptedManifest.current = playback.manifestUrl;
    entry.ensureLoaded(true);
  }, [active, entry, hubSnapshot.resolutionFailed, hubSnapshot.status, playback, vodVideoId]);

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
  const desiredView = hasQuery ? activeSearchView : preferredView;
  const effectiveView: TranscriptBrowseView =
    sections.length > 0 && desiredView === 'sections' ? 'sections' : 'transcript';

  const retry = useCallback((): void => {
    attemptedManifest.current = vodPlayback.getByVideoId(vodVideoId)?.manifestUrl ?? null;
    entry?.ensureLoaded(true);
  }, [entry, vodVideoId]);

  const exportTranscript = useCallback((): void => {
    if (!hubSnapshot.index.lines.length) return;
    exportTranscriptAsText(hubSnapshot.index.lines, hubSnapshot.index.sections, formatSearchTime);
  }, [hubSnapshot.index.lines, hubSnapshot.index.sections]);

  const status: TranscriptStatus =
    !active || !hasVodRoute
      ? 'idle'
      : hubSnapshot.status === 'idle' || hubSnapshot.status === 'resolving'
        ? 'loading'
        : hubSnapshot.status;

  const indexing = Boolean(
    active &&
    hasVodRoute &&
    (hubSnapshot.status === 'resolving' || (hubSnapshot.activeTrack && !hubSnapshot.done && !hubSnapshot.error)),
  );

  const progress =
    hubSnapshot.totalSegments > 0 ? Math.min(1, hubSnapshot.loadedSegments / hubSnapshot.totalSegments) : 0;

  return {
    status,
    activeTrack: hubSnapshot.activeTrack,
    chunkCount: hubSnapshot.index.lines.length,
    sections,
    visibleSections,
    sectionHitCounts,
    viewMode: effectiveView,
    loadedSegments: hubSnapshot.loadedSegments,
    totalSegments: hubSnapshot.totalSegments,
    progress,
    indexing,
    error: hubSnapshot.error,
    query,
    newestFirst,
    matches: searchResult.matches,
    exactCount: searchResult.exactCount,
    fuzzyCount: searchResult.fuzzyCount,
    matchMode: searchResult.mode,
    canExport: Boolean(hasVodRoute && hubSnapshot.index.lines.length > 0),
    setQuery,
    setNewestFirst,
    setViewMode,
    retry,
    exportTranscript,
  };
}

export type VodTranscriptState = ReturnType<typeof useVodTranscript>;
