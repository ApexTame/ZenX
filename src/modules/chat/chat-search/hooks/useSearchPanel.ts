import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useChatContext } from '~/app/chat/ChatContext';
import { seekPlayerVideo } from '~/composables/usePlayerHost';
import type { ChatSearchSession } from '~/modules/chat/chat-search/core/searchSession';
import { formatSearchTime } from '~/modules/chat/chat-search/core/searchTime';
import type { SearchMessage, SearchQuery, SearchTab } from '~/modules/chat/chat-search/core/searchTypes';
import { useTimeRange } from '~/modules/chat/chat-search/hooks/useTimeRange';

const timestampFormatter = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

export interface CopyNotice {
  x: number;
  y: number;
  text: string;
}

export function useSearchPanel(session: ChatSearchSession) {
  const { state, replayVideo, isVod, settings, host } = useChatContext();
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [query, setQuery] = useState(session.getQuery);
  const [tab, setTab] = useState<SearchTab>('search');
  const [copyNotice, setCopyNotice] = useState<CopyNotice | null>(null);

  const source = state.replaySource;
  const offset = source ? source.startedAt + source.offsetSeconds * 1_000 : 0;
  const timeRange = useTimeRange(replayVideo, offset);
  const { from, to } = timeRange;
  const rangeValid = !isVod || timeRange.valid;

  const ready =
    !isVod ||
    (!snapshot.loading &&
      (snapshot.limitReached ||
        (snapshot.range !== null &&
          snapshot.range.from <= offset + from * 1_000 &&
          snapshot.range.to >= offset + to * 1_000)));

  useEffect(() => {
    session.setStatsEnabled(tab === 'stats');
    return (): void => session.setStatsEnabled(false);
  }, [session, tab]);

  useEffect(() => {
    if (!rangeValid) return;
    session.setQuery({
      ...query,
      from: isVod ? offset + from * 1_000 : 0,
      to: isVod ? offset + to * 1_000 : Number.MAX_SAFE_INTEGER,
    });
  }, [from, isVod, offset, query, rangeValid, session, to]);

  useEffect(() => {
    if (!isVod || !rangeValid || !source || !state.historyChannelId) return;
    const channelId = state.historyChannelId;
    // Wait briefly for playback metadata and coalesce applied VOD ranges before fetching.
    const timer = setTimeout(() => session.loadVod(channelId, source, from, to), 300);
    return (): void => {
      clearTimeout(timer);
      session.cancelVod();
    };
  }, [from, isVod, rangeValid, session, source, state.historyChannelId, to]);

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

  const copy = useCallback((value: string, x: number, y: number): void => {
    const position = {
      x: Math.max(8, Math.min(x + 8, window.innerWidth - 180)),
      y: Math.max(8, Math.min(y + 8, window.innerHeight - 40)),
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
        const seconds = source ? (stored.time - offset) / 1_000 : null;
        const time =
          seconds === null || timeRange.mode === 'local'
            ? timestampFormatter.format(stored.time)
            : formatSearchTime(seconds);
        entries.push({ message: stored.message, time, seconds });
      }
      return entries;
    },
    [offset, session, source, timeRange.mode],
  );

  const messages = useMemo(() => resolveMessages(snapshot.results.ids), [resolveMessages, snapshot.results.ids]);
  const context = useMemo(
    () => resolveMessages(snapshot.results.contextIds),
    [resolveMessages, snapshot.results.contextIds],
  );

  const retry = useCallback((): void => {
    if (rangeValid && source && state.historyChannelId) session.loadVod(state.historyChannelId, source, from, to);
  }, [from, rangeValid, session, source, state.historyChannelId, to]);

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
