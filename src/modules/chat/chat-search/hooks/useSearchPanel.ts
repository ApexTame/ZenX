import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { MouseEvent } from 'react';
import { useChatContext } from '~/app/chat/ChatContext';
import { seekPlayerVideo } from '~/composables/usePlayerHost';
import type { ChatSearchSession } from '~/modules/chat/chat-search/core/searchSession';
import { createSearchClock, formatSearchTime, timestampFormatter } from '~/modules/chat/chat-search/core/searchTime';
import type { SearchMessage, SearchQuery, SearchTab } from '~/modules/chat/chat-search/core/searchTypes';
import { useTimeRange } from '~/modules/chat/chat-search/hooks/useTimeRange';

export interface CopyNotice {
  x: number;
  y: number;
  text: string;
}

export function useSearchPanel(session: ChatSearchSession, closing: boolean) {
  const { state, replayVideo, replayClock, retryChannel, isVod, settings, host } = useChatContext();
  const progress = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [query, setQuery] = useState(session.getQuery);
  const [tab, setTab] = useState<SearchTab>('search');
  const [copyNotice, setCopyNotice] = useState<CopyNotice | null>(null);

  const source = state.replaySource;
  const metadataError = isVod && !source ? state.error : null;
  const snapshot = metadataError ? { ...progress, error: metadataError } : progress;
  const offset = source ? source.startedAt + source.offsetSeconds * 1_000 : 0;
  const clock = useMemo(() => createSearchClock(offset, replayClock), [offset, replayClock]);
  const timeRange = useTimeRange(replayVideo, clock);
  const from = isVod ? clock.timestamp(timeRange.from) : 0;
  const to = isVod ? clock.timestamp(timeRange.to) : Number.MAX_SAFE_INTEGER;
  const rangeValid = !isVod || timeRange.valid;

  const ready =
    !isVod ||
    (rangeValid &&
      !snapshot.loading &&
      (snapshot.limitReached || (snapshot.range !== null && snapshot.range.from <= from && snapshot.range.to >= to)));

  useEffect(() => {
    session.setStatsEnabled(tab === 'stats');
    return (): void => session.setStatsEnabled(false);
  }, [session, tab]);

  useEffect(() => {
    if (!rangeValid) return;
    session.setQuery({ ...query, from, to });
  }, [from, query, rangeValid, session, to]);

  useEffect(() => {
    if (closing || !isVod || !rangeValid || !source || !state.historyChannelId) return;
    const channelId = state.historyChannelId;
    // Wait briefly for playback metadata and coalesce applied VOD ranges before fetching.
    const timer = setTimeout(() => session.loadVod(channelId, from, to), 300);
    return (): void => {
      clearTimeout(timer);
      session.cancelVod();
    };
  }, [closing, from, isVod, rangeValid, session, source, state.historyChannelId, to]);

  useEffect(() => {
    if (!copyNotice) return;
    const timer = setTimeout(() => setCopyNotice(null), 1_800);
    const dismiss = (): void => setCopyNotice(null);
    document.addEventListener('pointerdown', dismiss);
    return (): void => {
      clearTimeout(timer);
      document.removeEventListener('pointerdown', dismiss);
    };
  }, [copyNotice]);

  const changeQuery = useCallback((patch: Partial<SearchQuery>): void => {
    setQuery((current) => ({ ...current, ...patch, contextId: patch.contextId ?? null }));
  }, []);

  const selectContext = useCallback(
    (id: string | null): void => {
      changeQuery({ contextId: id });
    },
    [changeQuery],
  );

  const filterStat = useCallback(
    (field: 'username' | 'emote', name: string): void => {
      changeQuery(field === 'emote' ? { text: name } : { username: name });
      setTab('search');
    },
    [changeQuery],
  );

  const seek = useCallback(
    (seconds: number): void => {
      if (replayVideo) seekPlayerVideo(replayVideo, seconds);
    },
    [replayVideo],
  );

  const copy = useCallback((event: MouseEvent<HTMLElement>, value: string): void => {
    event.preventDefault();
    event.stopPropagation();
    const position = {
      x: Math.max(8, Math.min(event.clientX + 8, window.innerWidth - 180)),
      y: Math.max(8, Math.min(event.clientY + 8, window.innerHeight - 40)),
    };
    navigator.clipboard.writeText(value).then(
      () => setCopyNotice({ ...position, text: 'Copied' }),
      () => setCopyNotice({ ...position, text: 'Could not copy' }),
    );
  }, []);

  const resolveMessages = useCallback(
    (ids: string[]): SearchMessage[] => {
      const entries: SearchMessage[] = [];
      for (const id of ids) {
        const stored = session.getMessage(id);
        if (!stored) continue;
        const seconds = source ? clock.seconds(stored.time) : null;
        const time =
          seconds === null || timeRange.mode === 'local'
            ? timestampFormatter.format(stored.time)
            : formatSearchTime(seconds);
        entries.push({ message: stored.message, time, seconds });
      }
      return entries;
    },
    [clock, session, source, timeRange.mode],
  );

  const messages = useMemo(() => resolveMessages(snapshot.results.ids), [resolveMessages, snapshot.results.ids]);
  const context = useMemo(
    () => resolveMessages(snapshot.results.contextIds),
    [resolveMessages, snapshot.results.contextIds],
  );

  const retry = useCallback((): void => {
    if (metadataError) return retryChannel();
    if (snapshot.results.error) return session.retryWorker();
    if (isVod && rangeValid && state.historyChannelId) session.loadVod(state.historyChannelId, from, to);
  }, [
    from,
    isVod,
    metadataError,
    rangeValid,
    retryChannel,
    session,
    snapshot.results.error,
    state.historyChannelId,
    to,
  ]);

  return {
    query,
    snapshot,
    tab,
    channel: state.channelSlug,
    emotes: settings.emotes,
    messages,
    context,
    copyNotice,
    pageDocument: host.ownerDocument,
    replayVideo,
    isVod,
    isClip: !isVod && source !== null,
    wholeVod: timeRange.wholeVod,
    range: { from, to, valid: rangeValid },
    ready,
    vod: isVod ? timeRange.input : null,
    setTab,
    changeQuery,
    selectContext,
    filterStat,
    seek,
    copy,
    retry,
  };
}

export type SearchPanelState = ReturnType<typeof useSearchPanel>;
