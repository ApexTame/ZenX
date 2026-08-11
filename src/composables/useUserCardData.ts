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
  loading: boolean;
  loadingMore: boolean;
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
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    controller.current?.abort();
    const nextController = new AbortController();
    controller.current = nextController;

    async function load(): Promise<void> {
      const [nextProfile, page] = await Promise.all([
        getUserCardProfile(channelSlug, request.sender, nextController.signal),
        canViewHistory && channelId
          ? getUserMessageHistory(channelId, request.sender.id, 0, nextController.signal)
          : Promise.resolve({ messages: [], cursor: null }),
      ]);
      if (nextController.signal.aborted) return;
      setProfile(nextProfile);
      setHistory(page.messages);
      setCursor(page.cursor);
      setLoading(false);
    }

    void load().catch(() => {
      if (!nextController.signal.aborted) setLoading(false);
    });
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
      })
      .catch(() => undefined)
      .finally(() => {
        if (!nextController.signal.aborted) setLoadingMore(false);
      });
  }, [channelId, cursor, loadingMore, request.sender.id]);

  const messages = useMemo(() => mergeUserCardMessages(history, sessionMessages), [history, sessionMessages]);

  return { profile, messages, loading, loadingMore, hasMore: cursor !== null, loadMore };
}
