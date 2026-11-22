import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useChatContext } from '~/app/chat/ChatContext';
import { shouldPrefetchOlderMessages } from '~/app/chat/user-card/userCardModel';
import { useUserCardHistory } from '~/app/chat/user-card/useUserCardHistory';
import type { KickChatSender } from '~/types/chat';

interface ScrollAnchor {
  element: HTMLElement;
  offset: number;
}

export function useChatSearchUserHistory(sender: KickChatSender) {
  const { state, timeline, moderation, isVod } = useChatContext();
  const canViewHistory = moderation.access.canModerate && !isVod;
  const history = useUserCardHistory(sender.id, state.channelId, canViewHistory, timeline);
  const { loadMore } = history;
  const scroller = useRef<HTMLDivElement>(null);
  const anchor = useRef<ScrollAnchor | null>(null);
  const loadingOlder = useRef(false);
  const [range, setRange] = useState<{ count: number | null; oldestId: string | null }>({ count: 40, oldestId: null });
  const firstIndex = range.oldestId ? history.messages.findIndex((message) => message.id === range.oldestId) : -1;
  const messages = useMemo(
    () => history.messages.slice(firstIndex >= 0 ? firstIndex : range.count === null ? 0 : -range.count).reverse(),
    [history.messages, firstIndex, range.count],
  );
  const hasMore = firstIndex > 0 || messages.length < history.messages.length || history.hasMore;

  const captureAnchor = useCallback((): void => {
    const element = scroller.current;
    if (!element) return;
    const top = element.getBoundingClientRect().top;
    const row = Array.from(element.querySelectorAll<HTMLElement>('.zenx-chat-search-message')).find(
      (message) => message.getBoundingClientRect().bottom > top,
    );
    anchor.current = row ? { element: row, offset: row.getBoundingClientRect().top - top } : null;
  }, []);

  const loadOlder = useCallback((): void => {
    if (!hasMore || history.loading || history.loadingMore || loadingOlder.current) return;
    loadingOlder.current = true;
    captureAnchor();
    const index = history.messages.findIndex((message) => message.id === messages.at(-1)?.id);
    if (index <= 0) loadMore();
    const nextIndex = Math.max(0, index - 40);
    setRange({
      count: null,
      oldestId: nextIndex > 0 ? (history.messages[nextIndex]?.id ?? null) : null,
    });
  }, [hasMore, history.loading, history.loadingMore, history.messages, loadMore, messages, captureAnchor]);

  const onScroll = (): void => {
    const element = scroller.current;
    if (!element) return;
    captureAnchor();
    if (element.scrollTop > 0 && range.count !== null && !range.oldestId)
      setRange({ ...range, oldestId: messages.at(-1)?.id ?? null });
    const remaining = element.scrollHeight - element.clientHeight - element.scrollTop;
    if (shouldPrefetchOlderMessages(remaining, element.clientHeight, hasMore, history.loadingMore)) loadOlder();
  };

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element || history.loading) return;
    if (element.scrollTop > 0 && anchor.current?.element.isConnected) {
      const nextOffset = anchor.current.element.getBoundingClientRect().top - element.getBoundingClientRect().top;
      element.scrollTop += nextOffset - anchor.current.offset;
    }
    captureAnchor();
    loadingOlder.current = history.loadingMore;
  }, [history.loading, history.loadingMore, messages, captureAnchor]);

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
      hasMore,
      canViewHistory,
    },
  };
}

export type ChatSearchUserHistory = ReturnType<typeof useChatSearchUserHistory>['history'];
