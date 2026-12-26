import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useChatContext } from '~/app/chat/ChatContext';
import { shouldPrefetchOlderMessages } from '~/app/chat/user-card/userCardModel';
import { useUserCardHistory } from '~/app/chat/user-card/useUserCardHistory';
import type { KickChatSender } from '~/types/chat';

const HistoryPageSize = 40;

interface ScrollAnchor {
  element: HTMLElement;
  offset: number;
}

function findVisibleRowAnchor(scroller: HTMLElement): ScrollAnchor | null {
  const top = scroller.getBoundingClientRect().top;
  for (const row of scroller.querySelectorAll<HTMLElement>('.zenx-search-message')) {
    const rect = row.getBoundingClientRect();
    if (rect.bottom > top) return { element: row, offset: rect.top - top };
  }
  return null;
}

function restoreScrollAnchor(scroller: HTMLElement, anchor: ScrollAnchor | null): void {
  if (!anchor?.element.isConnected || scroller.scrollTop <= 0) return;
  const nextOffset = anchor.element.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  scroller.scrollTop += nextOffset - anchor.offset;
}

export function useUserHistory(sender: KickChatSender) {
  const { state, timeline, moderation, isVod } = useChatContext();
  const canViewHistory = moderation.access.canModerate && !isVod;
  const history = useUserCardHistory(sender.id, state.channelId, canViewHistory, timeline);
  const { loadMore } = history;

  const scroller = useRef<HTMLDivElement>(null);
  const anchor = useRef<ScrollAnchor | null>(null);
  const loadingOlder = useRef(false);
  const [windowState, setWindowState] = useState<{ count: number | null; oldestId: string | null }>({
    count: HistoryPageSize,
    oldestId: null,
  });

  const firstIndex = windowState.oldestId
    ? history.messages.findIndex((message) => message.id === windowState.oldestId)
    : -1;

  const messages = useMemo(() => {
    const sliceStart = firstIndex >= 0 ? firstIndex : windowState.count === null ? 0 : -windowState.count;
    return history.messages.slice(sliceStart).reverse();
  }, [firstIndex, history.messages, windowState.count]);

  const hasMore = firstIndex > 0 || messages.length < history.messages.length || history.hasMore;

  const captureAnchor = useCallback((): void => {
    const element = scroller.current;
    if (element) anchor.current = findVisibleRowAnchor(element);
  }, []);

  const loadOlder = useCallback((): void => {
    if (!hasMore || history.loading || history.loadingMore || loadingOlder.current) return;
    loadingOlder.current = true;
    captureAnchor();

    const oldestVisibleId = messages.at(-1)?.id;
    const index = oldestVisibleId ? history.messages.findIndex((message) => message.id === oldestVisibleId) : -1;
    if (index <= 0) loadMore();

    const nextIndex = Math.max(0, index - HistoryPageSize);
    setWindowState({
      count: null,
      oldestId: nextIndex > 0 ? (history.messages[nextIndex]?.id ?? null) : null,
    });
  }, [captureAnchor, hasMore, history.loading, history.loadingMore, history.messages, loadMore, messages]);

  const onScroll = useCallback((): void => {
    const element = scroller.current;
    if (!element) return;
    captureAnchor();
    if (element.scrollTop > 0 && windowState.count !== null && !windowState.oldestId) {
      setWindowState({ ...windowState, oldestId: messages.at(-1)?.id ?? null });
    }
    const remaining = element.scrollHeight - element.clientHeight - element.scrollTop;
    if (shouldPrefetchOlderMessages(remaining, element.clientHeight, hasMore, history.loadingMore)) loadOlder();
  }, [captureAnchor, hasMore, history.loadingMore, loadOlder, messages, windowState]);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element || history.loading) return;
    restoreScrollAnchor(element, anchor.current);
    captureAnchor();
    loadingOlder.current = history.loadingMore;
  }, [captureAnchor, history.loading, history.loadingMore, messages]);

  useEffect(() => {
    const element = scroller.current;
    if (element && element.scrollHeight <= element.clientHeight + 1) loadOlder();
  }, [loadOlder]);

  return {
    scroller,
    onScroll,
    history: {
      messages,
      sender: history.messages.at(-1)?.sender ?? sender,
      loading: history.loading,
      loadingMore: history.loadingMore,
      error: history.error,
      retry: history.retry,
      hasMore,
      canViewHistory,
    },
  };
}

export type UserHistoryState = ReturnType<typeof useUserHistory>['history'];
