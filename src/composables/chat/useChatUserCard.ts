import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MentionClickHandler } from '~/types/chat';
import type { UserCardRequest } from '~/types/user';
import type { ChatTimeline } from '~/common/chat/chatTimeline';
import { getChannelUser } from '~/lib/Kick/getUser';
import { getChatHostInput } from '~/common/chat/chatHost';
import { useNativeUserCommand } from '~/composables/chat/useNativeUserCommand';

interface ChatUserCardOptions {
  channelSlug: string;
  timeline: ChatTimeline;
  host: HTMLElement;
  canModerate: boolean;
}

export function useChatUserCard({ channelSlug, timeline, host, canModerate }: ChatUserCardOptions) {
  const scope = useMemo(() => ({ channelSlug, timeline, host }), [channelSlug, timeline, host]);
  const [card, updateUserCard] = useState<{ scope: typeof scope; request: UserCardRequest } | null>(null);
  const pending = useRef<AbortController | null>(null);
  const setUserCard = useCallback(
    (request: UserCardRequest | null): void => {
      pending.current?.abort();
      pending.current = null;
      updateUserCard(request ? { scope, request } : null);
    },
    [scope],
  );
  const closeUserCard = useCallback((): void => setUserCard(null), [setUserCard]);
  useEffect(
    () => () => {
      pending.current?.abort();
      pending.current = null;
    },
    [scope],
  );
  const openUserCard = useCallback<MentionClickHandler>(
    (username, x, y): void => {
      pending.current?.abort();
      pending.current = null;
      const bounds =
        Number.isFinite(x) && Number.isFinite(y) ? undefined : (getChatHostInput(host) ?? host).getBoundingClientRect();
      const position = {
        x: Number.isFinite(x) ? x : (bounds?.right ?? window.innerWidth - 12),
        y: Number.isFinite(y) ? y : (bounds?.top ?? window.innerHeight - 80),
      };
      const sender = timeline.getParticipant(username);
      if (sender) {
        setUserCard({ sender, ...position });
        return;
      }
      const controller = new AbortController();
      pending.current = controller;
      void getChannelUser(channelSlug, username, controller.signal)
        .then((sender) => {
          if (!controller.signal.aborted && pending.current === controller) setUserCard({ sender, ...position });
        })
        .catch(() => undefined)
        .finally(() => {
          if (pending.current === controller) pending.current = null;
        });
    },
    [channelSlug, host, setUserCard, timeline],
  );
  const openNativeUserCard = useCallback(
    (username: string): void => openUserCard(username, Number.NaN, Number.NaN),
    [openUserCard],
  );
  useNativeUserCommand(canModerate, host, openNativeUserCard);
  return { userCard: card?.scope === scope ? card.request : null, setUserCard, openUserCard, closeUserCard };
}
