import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { mergeUserCardMessages } from '~/common/chat/userCardModel';
import { getUserCardProfile, getUserMessageHistory } from '~/lib/Kick/getUser';
import type { UserCardMessage, UserCardProfile, UserCardRequest } from '~/types/user';

const emptyProfile: UserCardProfile = {
  profileImageUrl: null,
  bannerImageUrl: null,
  accountCreatedAt: null,
  followedAt: null,
  subscribedAt: null,
  monthsSubscribed: null,
  isSubscribed: null,
  isLive: false,
  banned: false,
};

interface UserCardData {
  profile: UserCardProfile;
  messages: UserCardMessage[];
  profileLoading: boolean;
  loading: boolean;
  loadingMore: boolean;
  historyVersion: number;
  hasMore: boolean;
  loadMore: () => void;
}

interface HistoryState {
  messages: UserCardMessage[];
  cursor: number | null;
  status: 'loading' | 'ready' | 'loading-more';
  version: number;
}

export function useUserCardData(
  request: UserCardRequest,
  channelSlug: string,
  channelId: number | null,
  canViewHistory: boolean,
  sessionMessages: UserCardMessage[],
): UserCardData {
  const [profile, setProfile] = useState({ value: emptyProfile, loading: true });
  const [history, setHistory] = useState<HistoryState>({
    messages: [],
    cursor: null,
    status: 'loading',
    version: 0,
  });
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    controller.current?.abort();
    const nextController = new AbortController();
    controller.current = nextController;

    async function loadProfile(): Promise<void> {
      try {
        const nextProfile = await getUserCardProfile(channelSlug, request.sender, nextController.signal);
        if (!nextController.signal.aborted) setProfile({ value: nextProfile, loading: false });
      } catch {
        // The deterministic Kick avatar remains available when profile lookup fails.
        if (!nextController.signal.aborted) setProfile((current) => ({ ...current, loading: false }));
      }
    }

    async function loadHistory(): Promise<void> {
      try {
        const page =
          canViewHistory && channelId
            ? await getUserMessageHistory(channelId, request.sender.id, 0, nextController.signal)
            : { messages: [], cursor: null };
        if (nextController.signal.aborted) return;
        setHistory((current) => ({ ...current, messages: page.messages, cursor: page.cursor, status: 'ready' }));
      } catch {
        // Session messages remain available when history lookup fails.
        if (!nextController.signal.aborted) setHistory((current) => ({ ...current, status: 'ready' }));
      }
    }

    void loadProfile();
    void loadHistory();
    return (): void => nextController.abort();
  }, [canViewHistory, channelId, channelSlug, request.sender]);

  const loadMore = useCallback((): void => {
    if (!channelId || history.cursor === null || history.status === 'loading-more') return;
    const nextController = controller.current;
    if (!nextController) return;
    setHistory((current) => ({ ...current, status: 'loading-more' }));
    void getUserMessageHistory(channelId, request.sender.id, history.cursor, nextController.signal)
      .then((page) => {
        if (nextController.signal.aborted) return;
        setHistory((current) => ({
          messages: mergeUserCardMessages(page.messages, current.messages),
          cursor: page.cursor,
          status: 'ready',
          version: current.version + 1,
        }));
      })
      .catch(() => {
        if (!nextController.signal.aborted) setHistory((current) => ({ ...current, status: 'ready' }));
      });
  }, [channelId, history.cursor, history.status, request.sender.id]);

  const messages = useMemo(
    () => mergeUserCardMessages(history.messages, sessionMessages),
    [history.messages, sessionMessages],
  );

  return {
    profile: profile.value,
    messages,
    profileLoading: profile.loading,
    loading: history.status === 'loading',
    loadingMore: history.status === 'loading-more',
    historyVersion: history.version,
    hasMore: history.cursor !== null,
    loadMore,
  };
}
