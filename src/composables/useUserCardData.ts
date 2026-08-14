import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { mergeUserCardMessages } from '~/common/userCard';
import { getUserCardProfile, getUserMessageHistory } from '~/lib/userCard';
import type { UserCardMessage, UserCardProfile, UserCardRequest } from '~/types/userCard';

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

export function useUserCardData(
  request: UserCardRequest,
  channelSlug: string,
  channelId: number | null,
  canViewHistory: boolean,
  sessionMessages: UserCardMessage[],
): UserCardData {
  const [profile, setProfile] = useState<UserCardProfile>(emptyProfile);
  const [history, setHistory] = useState<UserCardMessage[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    controller.current?.abort();
    const nextController = new AbortController();
    controller.current = nextController;

    async function loadProfile(): Promise<void> {
      try {
        const nextProfile = await getUserCardProfile(channelSlug, request.sender, nextController.signal);
        if (!nextController.signal.aborted) setProfile(nextProfile);
      } catch {
        // The deterministic Kick avatar remains available when profile lookup fails.
      } finally {
        if (!nextController.signal.aborted) setProfileLoading(false);
      }
    }

    async function loadHistory(): Promise<void> {
      try {
        const page =
          canViewHistory && channelId
            ? await getUserMessageHistory(channelId, request.sender.id, 0, nextController.signal)
            : { messages: [], cursor: null };
        if (nextController.signal.aborted) return;
        setHistory(page.messages);
        setCursor(page.cursor);
      } catch {
        // Session messages remain available when history lookup fails.
      } finally {
        if (!nextController.signal.aborted) setLoading(false);
      }
    }

    void loadProfile();
    void loadHistory();
    return (): void => nextController.abort();
  }, [canViewHistory, channelId, channelSlug, request.sender]);

  const loadMore = useCallback((): void => {
    if (!channelId || cursor === null || loadingMore) return;
    const nextController = controller.current;
    if (!nextController) return;
    setLoadingMore(true);
    void getUserMessageHistory(channelId, request.sender.id, cursor, nextController.signal)
      .then((page) => {
        if (nextController.signal.aborted) return;
        setHistory((current) => mergeUserCardMessages(page.messages, current));
        setCursor(page.cursor);
        setHistoryVersion((current) => current + 1);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!nextController.signal.aborted) setLoadingMore(false);
      });
  }, [channelId, cursor, loadingMore, request.sender.id]);

  const messages = useMemo(() => mergeUserCardMessages(history, sessionMessages), [history, sessionMessages]);

  return {
    profile,
    messages,
    profileLoading,
    loading,
    loadingMore,
    historyVersion,
    hasMore: cursor !== null,
    loadMore,
  };
}
