import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KickChatSender, MentionClickHandler } from '~/types/chat';
import type { ChatFeedItem } from '~/types/events';
import type { UserCardMessage, UserCardRequest } from '~/types/user';
import { getChannelUser } from '~/lib/Kick/getUser';
import { useNativeUserCommand } from '~/composables/chat/useNativeUserCommand';

interface ChatUserCardOptions {
  channelSlug: string;
  items: ChatFeedItem[];
  firstLiveMessageId: string | null;
  chatters: Map<string, KickChatSender>;
  canModerate: boolean;
}

interface ChatUserCard {
  userCard: UserCardRequest | null;
  setUserCard: (request: UserCardRequest | null) => void;
  userMessages: UserCardMessage[];
  openUserCard: MentionClickHandler;
}

export function useChatUserCard({
  channelSlug,
  items,
  firstLiveMessageId,
  chatters,
  canModerate,
}: ChatUserCardOptions): ChatUserCard {
  const [userCard, updateUserCard] = useState<UserCardRequest | null>(null);
  const pendingLookup = useRef<AbortController | null>(null);
  const setUserCard = useCallback((request: UserCardRequest | null): void => {
    pendingLookup.current?.abort();
    pendingLookup.current = null;
    updateUserCard(request);
  }, []);

  useEffect(
    () => (): void => {
      pendingLookup.current?.abort();
      pendingLookup.current = null;
    },
    [channelSlug],
  );

  const userMessages = useMemo<UserCardMessage[]>(() => {
    if (!userCard) return [];
    let sessionStarted = false;
    return items.flatMap((item) => {
      if (item.kind !== 'message') return [];
      if (item.message.id === firstLiveMessageId) sessionStarted = true;
      if (item.message.sender.id !== userCard.sender.id) return [];
      return [
        {
          id: item.message.id,
          content: item.message.content,
          createdAt: item.message.createdAt,
          moderationState: item.message.moderationState,
          moderationActive: item.message.moderationActive,
          session: sessionStarted,
        },
      ];
    });
  }, [firstLiveMessageId, items, userCard]);
  const openUserCard = useCallback<MentionClickHandler>(
    (username, x, y): void => {
      pendingLookup.current?.abort();
      pendingLookup.current = null;
      const normalizedUsername = username.toLocaleLowerCase();
      const input = document.querySelector<HTMLElement>('#chat-input-wrapper');
      const bounds = input?.getBoundingClientRect();
      const position = {
        x: Number.isFinite(x) ? x : (bounds?.right ?? window.innerWidth - 12),
        y: Number.isFinite(y) ? y : (bounds?.top ?? window.innerHeight - 80),
      };
      const loadedSender = chatters.get(normalizedUsername);
      if (loadedSender) {
        setUserCard({ sender: loadedSender, ...position });
        return;
      }

      const controller = new AbortController();
      pendingLookup.current = controller;
      void getChannelUser(channelSlug, username, controller.signal)
        .then((sender) => {
          if (!controller.signal.aborted) setUserCard({ sender, ...position });
        })
        .catch(() => undefined);
    },
    [channelSlug, chatters, setUserCard],
  );
  const openNativeUserCard = useCallback(
    (username: string): void => openUserCard(username, Number.NaN, Number.NaN),
    [openUserCard],
  );
  useNativeUserCommand(canModerate, openNativeUserCard);
  return { userCard, setUserCard, userMessages, openUserCard };
}
