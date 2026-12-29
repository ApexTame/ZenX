import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useChatContext } from '~/app/chat/ChatContext';
import { shouldPrefetchOlderMessages } from '~/app/chat/user-card/userCardModel';
import { useUserCardHistory } from '~/app/chat/user-card/useUserCardHistory';
import { captureScrollSnapshot } from '~/app/chat/user-card/useUserCardHistoryScroll';
import type { ScrollSnapshot } from '~/app/chat/user-card/useUserCardHistoryScroll';
import type { KickChatSender } from '~/types/chat';

const HistoryPageSize = 40;

function restoreScrollAnchor(scroller: HTMLElement, snapshot: ScrollSnapshot | null): void {
  if (!snapshot?.anchor.isConnected || scroller.scrollTop <= 0) return;
  const nextOffset = snapshot.anchor.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  scroller.scrollTop += nextOffset - snapshot.offset;
}

export function useUserHistory(sender: KickChatSender) {
  const { state, timeline, moderation, isVod } = useChatContext();
  const canViewHistory = moderation.access.canModerate && !isVod;
  const history = useUserCardHistory(sender.id, state.channelId, canViewHistory, timeline);
  const { loadMore } = history;

  const scroller = useRef<HTMLDivElement>(null);
  const anchor = useRef<ScrollSnapshot | null>(null);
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

  const hiddenCount = history.messages.length - messages.length;
  const hasMore = hiddenCount > 0 || history.hasMore;

  const captureAnchor = useCallback((): void => {
    const element = scroller.current;
    if (element) anchor.current = captureScrollSnapshot(element, '.zenx-search-message');
  }, []);

  const loadOlder = useCallback((): void => {
    if (!hasMore || history.loading || history.loadingMore || loadingOlder.current) return;
    loadingOlder.current = true;
    captureAnchor();

    if (hiddenCount === 0) loadMore();

    const nextIndex = hiddenCount - HistoryPageSize;
    setWindowState({
      count: null,
      oldestId: nextIndex > 0 ? history.messages[nextIndex].id : null,
    });
  }, [captureAnchor, hasMore, hiddenCount, history.loading, history.loadingMore, history.messages, loadMore]);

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
      retry: loadMore,
      hasMore,
      canViewHistory,
    },
  };
}

export type UserHistoryState = ReturnType<typeof useUserHistory>['history'];
