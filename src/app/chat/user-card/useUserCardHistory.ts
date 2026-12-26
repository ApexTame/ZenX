import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { hasActiveUserModeration, mergeUserCardMessages } from '~/app/chat/user-card/userCardModel';
import { getUserMessageHistory } from '~/lib/Kick/getUser';
import type { ChatTimeline } from '~/common/chat/chatTimeline';
import type { UserCardMessage } from '~/types/user';

interface HistoryState {
  scope: HistoryScope;
  messages: UserCardMessage[];
  cursor: number | null;
  status: 'loading' | 'ready' | 'loading-more' | 'error';
  version: number;
}

interface HistoryScope {
  userId: number;
  channelId: number | null;
  canViewHistory: boolean;
  timeline: ChatTimeline;
}

const emptyHistory = { messages: [] as UserCardMessage[], cursor: null, status: 'loading' as const, version: 0 };

export function useUserCardHistory(
  userId: number,
  channelId: number | null,
  canViewHistory: boolean,
  timeline: ChatTimeline,
) {
  const subscribe = useCallback(
    (listener: () => void) => timeline.subscribeUserMessages(userId, listener),
    [timeline, userId],
  );
  const getSnapshot = useCallback(() => timeline.getUserMessages(userId), [timeline, userId]);
  const sessionMessages = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const scope = useMemo(
    () => ({ userId, channelId, canViewHistory, timeline }),
    [userId, channelId, canViewHistory, timeline],
  );
  const [state, setHistory] = useState<HistoryState | null>(null);
  const history = state?.scope === scope ? state : emptyHistory;
  const request = useRef<{ scope: HistoryScope; controller: AbortController; busy: boolean } | null>(null);

  useEffect(() => {
    const next = new AbortController();
    const session = { scope, controller: next, busy: true };
    request.current = session;
    (scope.canViewHistory && scope.channelId
      ? getUserMessageHistory(scope.channelId, scope.userId, 0, next.signal)
      : Promise.resolve({ messages: [], cursor: null })
    )
      .then((page) => {
        if (!next.signal.aborted)
          setHistory({ scope, messages: page.messages, cursor: page.cursor, status: 'ready', version: 0 });
      })
      .catch(() => {
        if (!next.signal.aborted) setHistory({ scope, ...emptyHistory, status: 'error', cursor: 0 });
      })
      .finally(() => {
        session.busy = false;
      });
    return (): void => {
      next.abort();
      if (request.current === session) request.current = null;
    };
  }, [scope]);

  const loadMore = useCallback((): void => {
    const session = request.current;
    if (
      !channelId ||
      !canViewHistory ||
      history.cursor === null ||
      !session ||
      session.scope !== scope ||
      session.busy ||
      session.controller.signal.aborted
    )
      return;
    session.busy = true;
    const { signal } = session.controller;
    const initial = history.cursor === 0;
    setHistory((current) =>
      current?.scope === scope ? { ...current, status: initial ? 'loading' : 'loading-more' } : current,
    );
    getUserMessageHistory(channelId, userId, history.cursor, signal)
      .then((page) => {
        if (!signal.aborted)
          setHistory((current) =>
            current?.scope === scope
              ? {
                  scope,
                  messages: mergeUserCardMessages(page.messages, current.messages),
                  cursor: page.cursor === current.cursor ? null : page.cursor,
                  status: 'ready',
                  version: current.version + 1,
                }
              : current,
          );
      })
      .catch(() => {
        if (!signal.aborted)
          setHistory((current) =>
            current?.scope === scope ? { ...current, status: 'error', version: current.version + 1 } : current,
          );
      })
      .finally(() => {
        session.busy = false;
      });
  }, [canViewHistory, channelId, history.cursor, userId, scope]);
  const messages = useMemo(
    () => mergeUserCardMessages(canViewHistory ? history.messages : [], sessionMessages),
    [canViewHistory, history.messages, sessionMessages],
  );
  return {
    messages,
    restricted: hasActiveUserModeration(sessionMessages),
    loading: canViewHistory && history.status === 'loading',
    loadingMore: canViewHistory && history.status === 'loading-more',
    historyVersion: history.version,
    hasMore: canViewHistory && history.status !== 'error' && history.cursor !== null && history.cursor > 0,
    error: canViewHistory && history.status === 'error',
    retry: loadMore,
    loadMore,
  };
}
