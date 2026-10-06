import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { mergeUserCardMessages } from '~/common/chat/userCardModel';
import { getUserMessageHistory } from '~/lib/Kick/getUser';
import type { ChatTimeline } from '~/common/chat/chatTimeline';
import type { UserCardMessage } from '~/types/user';

interface HistoryState {
  messages: UserCardMessage[];
  cursor: number | null;
  status: 'loading' | 'ready' | 'loading-more';
  version: number;
}

export function useUserCardHistory(
  userId: number,
  channelId: number | null,
  canViewHistory: boolean,
  timeline: ChatTimeline,
) {
  const sessionMessages = useSyncExternalStore(
    (listener) => timeline.subscribeUserMessages(userId, listener),
    () => timeline.getUserMessages(userId),
    () => timeline.getUserMessages(userId),
  );
  const [history, setHistory] = useState<HistoryState>({ messages: [], cursor: null, status: 'loading', version: 0 });
  const controller = useRef<AbortController | null>(null);
  const loadingMore = useRef(false);

  useEffect(() => {
    const next = new AbortController();
    controller.current = next;
    void (
      canViewHistory && channelId
        ? getUserMessageHistory(channelId, userId, 0, next.signal)
        : Promise.resolve({ messages: [], cursor: null })
    )
      .then((page) => {
        if (!next.signal.aborted)
          setHistory({ messages: page.messages, cursor: page.cursor, status: 'ready', version: 0 });
      })
      .catch(() => {
        if (!next.signal.aborted) setHistory((current) => ({ ...current, status: 'ready' }));
      });
    return (): void => {
      next.abort();
      loadingMore.current = false;
    };
  }, [canViewHistory, channelId, userId]);

  const loadMore = useCallback((): void => {
    const next = controller.current;
    if (!channelId || !canViewHistory || history.cursor === null || loadingMore.current || !next || next.signal.aborted)
      return;
    loadingMore.current = true;
    setHistory((current) => ({ ...current, status: 'loading-more' }));
    void getUserMessageHistory(channelId, userId, history.cursor, next.signal)
      .then((page) => {
        if (!next.signal.aborted)
          setHistory((current) => ({
            messages: mergeUserCardMessages(page.messages, current.messages),
            cursor: page.cursor,
            status: 'ready',
            version: current.version + 1,
          }));
      })
      .catch(() => {
        if (!next.signal.aborted) setHistory((current) => ({ ...current, status: 'ready' }));
      })
      .finally(() => {
        if (controller.current === next) loadingMore.current = false;
      });
  }, [canViewHistory, channelId, history.cursor, userId]);
  const messages = useMemo(
    () => mergeUserCardMessages(canViewHistory ? history.messages : [], sessionMessages),
    [canViewHistory, history.messages, sessionMessages],
  );
  return {
    messages,
    loading: canViewHistory && history.status === 'loading',
    loadingMore: canViewHistory && history.status === 'loading-more',
    historyVersion: history.version,
    hasMore: canViewHistory && history.cursor !== null,
    loadMore,
  };
}
