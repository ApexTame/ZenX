import { useMemo, useRef } from 'react';
import { ChatList } from '~/app/chat/Chat/ChatList';
import { ChatScrollButton } from '~/app/chat/Chat/ChatScrollButton';
import { ChatStatus } from '~/app/chat/Chat/ChatStatus';
import { SubscriberBadgeProvider } from '~/app/chat/badges/Badges';
import { UserCard } from '~/app/chat/user-card/UserCard';
import { useChatSession } from '~/composables/chat/useChatSession';
import { useChatScroll } from '~/composables/useChatScroll';
import { useCustomScrollbar } from '~/composables/useCustomScrollbar';
import { useChannelEmotes } from '~/composables/useEmotes';
import { useChatUserCard } from '~/composables/chat/useChatUserCard';
import type { ChatModule } from '~/modules/moduleDefinition';
import type { KickRoute } from '~/types/playback';
import { createChatterMap, retainChatItems } from '~/common/chat/chatFeed';
import type { KickChatActions } from '~/common/chat/kickChatHook';

interface ChatAppProps {
  route: KickRoute;
  chatModules: ChatModule[];
  chatActions: KickChatActions;
}

export function ChatApp({ route, chatModules, chatActions }: ChatAppProps): React.JSX.Element {
  const { state, moderation, settings, loadPreviousReplayMessages } = useChatSession(route);
  useChannelEmotes(state.channelSlug || route.channelSlug);
  const scrollbar = useRef<HTMLDivElement>(null);
  const scrollbarThumb = useRef<HTMLDivElement>(null);
  const rollingItems = useMemo(
    () => (state.replaySource ? state.items : retainChatItems(state.items, settings.performance.historyLimit)),
    [settings.performance.historyLimit, state.items, state.replaySource],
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
    state.replaySource ? 0 : settings.performance.catchUpDuration,
  );
  useCustomScrollbar(scroller, scrollbar, scrollbarThumb);
  const { userCard, setUserCard, userMessages, openUserCard } = useChatUserCard({
    channelSlug: state.channelSlug || route.channelSlug,
    items: state.items,
    firstLiveMessageId: state.firstLiveMessageId,
    chatters,
    canModerate: moderation.access.canModerate,
  });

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
                highlightMessageSettings={settings.messageHighlights}
                currentUsername={settings.currentUser?.username ?? null}
                zenxAccentColor={settings.accentColor}
                firstLiveMessageId={state.firstLiveMessageId}
                onUserClick={setUserCard}
                chatters={chatters}
                onMentionClick={openUserCard}
                chatActions={chatActions}
                isVod={route.kind === 'vod'}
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
      {chatModules.map(({ id, Component }) => (
        <Component
          key={id}
          items={state.items}
          rollingItems={rollingItems}
          moderation={moderation}
          currentUsername={settings.currentUser?.username ?? null}
          firstLiveMessageId={state.firstLiveMessageId}
        />
      ))}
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
