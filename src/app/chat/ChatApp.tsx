import { useCallback, useMemo, useRef, useState } from 'react';
import { ChatList } from '~/app/chat/Chat/ChatList';
import { ChatScrollButton } from '~/app/chat/Chat/ChatScrollButton';
import { ChatStatus } from '~/app/chat/Chat/ChatStatus';
import { SubscriberBadgeProvider } from '~/app/chat/badges/Badges';
import { ReplyBar } from '~/app/chat/reply/ReplyBar';
import { UserCard } from '~/app/chat/user-card/UserCard';
import { useChatSession } from '~/composables/chat/useChatSession';
import { useChatScroll } from '~/composables/useChatScroll';
import { useCustomScrollbar } from '~/composables/useCustomScrollbar';
import { useChannelEmotes } from '~/composables/useEmotes';
import { useNativeUserCommand } from '~/composables/chat/useNativeUserCommand';
import { CustomCommandMenu } from '~/modules/custom-commands/CustomCommandMenu';
import { ModLogger } from '~/modules/mod-logger/ModLogger';
import type { KickRoute } from '~/types/playback';
import type { MentionClickHandler } from '~/types/chat';
import type { UserCardMessage, UserCardRequest } from '~/types/userCard';
import { getChannelUser } from '~/lib/userCard';
import { createChatterMap } from '~/common/chat';
import { retainChatItems } from '~/common/messages';

interface ChatAppProps {
  route: KickRoute;
}

export function ChatApp({ route }: ChatAppProps): React.JSX.Element {
  const [userCard, setUserCard] = useState<UserCardRequest | null>(null);
  const { state, moderation, settings, loadPreviousReplayMessages } = useChatSession(route);
  useChannelEmotes(state.channelSlug || route.channelSlug);
  const scrollbar = useRef<HTMLDivElement>(null);
  const scrollbarThumb = useRef<HTMLDivElement>(null);
  const rollingItems = useMemo(
    () => retainChatItems(state.items, settings.performance.historyLimit),
    [settings.performance.historyLimit, state.items],
  );
  const chatters = useMemo(() => createChatterMap(state.items), [state.items]);
  const {
    items: visibleItems,
    onScroll,
    paused,
    pendingCount,
    resume,
    scroller,
  } = useChatScroll(
    rollingItems,
    state.replaySource ? loadPreviousReplayMessages : undefined,
    settings.performance.catchUpDuration,
  );
  useCustomScrollbar(scroller, scrollbar, scrollbarThumb);
  const userMessages = useMemo<UserCardMessage[]>(() => {
    if (!userCard) return [];
    let sessionStarted = false;
    return state.items.flatMap((item) => {
      if (item.kind !== 'message') return [];
      if (item.message.id === state.firstLiveMessageId) sessionStarted = true;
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
  }, [state.firstLiveMessageId, state.items, userCard]);
  const openUserCard = useCallback<MentionClickHandler>(
    (username, x, y): void => {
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
      void getChannelUser(state.channelSlug || route.channelSlug, username, controller.signal)
        .then((sender) => setUserCard({ sender, ...position }))
        .catch(() => undefined);
    },
    [chatters, route.channelSlug, state.channelSlug],
  );
  const openNativeUserCard = useCallback(
    (username: string): void => openUserCard(username, Number.NaN, Number.NaN),
    [openUserCard],
  );
  useNativeUserCommand(moderation.access.canModerate, openNativeUserCard);

  return (
    <SubscriberBadgeProvider badges={state.subscriberBadges}>
      <div className="zenx-chat-content">
        <div ref={scroller} className="zenx-chat-scroller" onScroll={onScroll}>
          <div id="zenx-message-container" className="zenx-message-container">
            {!state.loading && state.chatroomId && (
              <ChatList
                items={visibleItems}
                moderation={moderation}
                emotes={settings.emotes}
                replayStartedAt={state.replaySource?.startedAt}
                highlightSettings={settings.highlights}
                currentUsername={settings.currentUser?.username ?? null}
                zenxAccentColor={settings.accentColor}
                firstLiveMessageId={state.firstLiveMessageId}
                onUserClick={setUserCard}
                chatters={chatters}
                onMentionClick={openUserCard}
              />
            )}
          </div>
        </div>
        <div ref={scrollbar} className="zenx-scrollbar" aria-hidden="true">
          <div ref={scrollbarThumb} className="zenx-scrollbar-thumb" />
        </div>
        <ChatStatus loading={state.loading} error={state.error} connection={state.connectionStatus} />
        <ChatScrollButton pendingCount={pendingCount} visible={paused} onResume={resume} />
      </div>
      <ReplyBar replayStartedAt={state.replaySource?.startedAt} emotes={settings.emotes} />
      <ModLogger items={state.items} />
      <CustomCommandMenu items={rollingItems} moderation={moderation} />
      {userCard && (
        <UserCard
          key={userCard.sender.id}
          request={userCard}
          channelSlug={state.channelSlug || route.channelSlug}
          channelId={state.channelId}
          chatroomId={state.chatroomId}
          currentUserId={settings.currentUser?.id ?? moderation.access.userId}
          subscriptionEnabled={state.subscriptionEnabled}
          broadcasterId={state.broadcasterId}
          moderation={moderation}
          emotes={settings.emotes}
          sessionMessages={userMessages}
          chatters={chatters}
          onMentionClick={openUserCard}
          onClose={() => setUserCard(null)}
        />
      )}
    </SubscriberBadgeProvider>
  );
}
