import { useCallback, useMemo, useRef, useState } from 'react';
import { ChatList } from '~/app/chat/Chat/ChatList';
import { ChatScrollButton } from '~/app/chat/Chat/ChatScrollButton';
import { SubscriberBadgeProvider } from '~/app/chat/badges/Badges';
import { ReplyBar } from '~/app/chat/reply/ReplyBar';
import { UserCard } from '~/app/chat/user-card/UserCard';
import { useChatSession } from '~/composables/chat/useChatSession';
import { useChatScroll } from '~/composables/useChatScroll';
import { useCustomScrollbar } from '~/composables/useCustomScrollbar';
import { useNativeUserCommand } from '~/composables/chat/useNativeUserCommand';
import { CustomCommandMenu } from '~/modules/custom-commands/CustomCommandMenu';
import { ModLogger } from '~/modules/mod-logger/ModLogger';
import type { KickRoute } from '~/types/playback';
import type { UserCardMessage, UserCardRequest } from '~/types/userCard';
import { getChannelUser } from '~/lib/userCard';

interface ChatAppProps {
  route: KickRoute;
}

export function ChatApp({ route }: ChatAppProps): React.JSX.Element {
  const [userCard, setUserCard] = useState<UserCardRequest | null>(null);
  const { state, moderation, settings, loadPreviousReplayMessages } = useChatSession(route);
  const scrollbar = useRef<HTMLDivElement>(null);
  const scrollbarThumb = useRef<HTMLDivElement>(null);
  const retainedItems = useMemo(
    () => state.items.slice(-settings.performance.historyLimit),
    [settings.performance.historyLimit, state.items],
  );
  const {
    items: visibleItems,
    onScroll,
    paused,
    pendingCount,
    resume,
    scroller,
  } = useChatScroll(
    retainedItems,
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
          session: sessionStarted,
        },
      ];
    });
  }, [state.firstLiveMessageId, state.items, userCard]);
  const openUserCard = useCallback(
    (username: string): void => {
      const normalizedUsername = username.toLocaleLowerCase();
      const loadedSender = [...state.items]
        .reverse()
        .find(
          (item) => item.kind === 'message' && item.message.sender.username.toLocaleLowerCase() === normalizedUsername,
        );
      const input = document.querySelector<HTMLElement>('#chat-input-wrapper');
      const bounds = input?.getBoundingClientRect();
      const position = { x: bounds?.right ?? window.innerWidth - 12, y: bounds?.top ?? window.innerHeight - 80 };
      if (loadedSender?.kind === 'message') {
        setUserCard({ sender: loadedSender.message.sender, ...position });
        return;
      }

      const controller = new AbortController();
      void getChannelUser(state.channelSlug || route.channelSlug, username, controller.signal)
        .then((sender) => setUserCard({ sender, ...position }))
        .catch(() => undefined);
    },
    [route.channelSlug, state.channelSlug, state.items],
  );
  useNativeUserCommand(moderation.access.canModerate, openUserCard);

  return (
    <SubscriberBadgeProvider badges={state.subscriberBadges}>
      <div className="scrollable-container zenx-chat-scroller">
        <div ref={scroller} className="scrollable-contents" onScroll={onScroll}>
          <div id="zenx-message-container" className="zenx-message-container">
            {state.loading && <div className="zenx-chat-status">Loading chat…</div>}
            {state.error && <div className="zenx-chat-status zenx-chat-status-error">{state.error}</div>}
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
              />
            )}
          </div>
        </div>
        <div ref={scrollbar} className="zenx-scrollbar" aria-hidden="true">
          <div ref={scrollbarThumb} className="zenx-scrollbar-thumb" />
        </div>
        <ChatScrollButton pendingCount={pendingCount} visible={paused} onResume={resume} />
      </div>
      <ReplyBar replayStartedAt={state.replaySource?.startedAt} emotes={settings.emotes} />
      <ModLogger items={state.items} canModerate={moderation.access.canModerate} />
      <CustomCommandMenu items={state.items} moderation={moderation} />
      {userCard && (
        <UserCard
          key={userCard.sender.id}
          request={userCard}
          channelSlug={state.channelSlug || route.channelSlug}
          channelId={state.channelId}
          broadcasterId={state.broadcasterId}
          moderation={moderation}
          emotes={settings.emotes}
          sessionMessages={userMessages}
          onClose={() => setUserCard(null)}
        />
      )}
    </SubscriberBadgeProvider>
  );
}
