import { useChannelEmotes } from '~/composables/useEmotes';
import { useChatSession } from '~/composables/chat/useChatSession';
import { useChatUserCard } from '~/composables/chat/useChatUserCard';
import { SubscriberBadgeProvider } from '~/app/chat/badges/Badges';
import { ChatContext, ChatInteractionsContext } from '~/app/chat/ChatContext';
import { ChatViewport } from '~/app/chat/Chat/ChatViewport';
import { ChatExtensions } from '~/app/chat/ChatExtensions';
import { UserCard } from '~/app/chat/user-card/UserCard';
import type { ChatModule } from '~/modules/moduleDefinition';
import type { KickRoute } from '~/types/playback';
import type { KickChatActions } from '~/common/chat/kickChatHook';

interface ChatAppProps {
  route: KickRoute;
  chatModules: ChatModule[];
  chatActions: KickChatActions;
  host: HTMLElement;
}

export function ChatApp({ route, chatModules, chatActions, host }: ChatAppProps): React.JSX.Element {
  const session = useChatSession(route);
  const { state, timeline, moderation } = session;
  useChannelEmotes(state.channelSlug, host, state.broadcasterId);
  const userCard = useChatUserCard({
    channelSlug: state.channelSlug,
    timeline,
    host,
    canModerate: moderation.access.canModerate,
  });
  const context = { ...session, host, chatActions, isVod: route.kind === 'vod' };
  const interactions = { onUserClick: userCard.setUserCard, onMentionClick: userCard.openUserCard };

  return (
    <ChatContext value={context}>
      <ChatInteractionsContext value={interactions}>
        <SubscriberBadgeProvider badges={state.subscriberBadges}>
          <ChatViewport />
          <ChatExtensions modules={chatModules} />
          {userCard.userCard && (
            <UserCard key={userCard.userCard.sender.id} request={userCard.userCard} onClose={userCard.closeUserCard} />
          )}
        </SubscriberBadgeProvider>
      </ChatInteractionsContext>
    </ChatContext>
  );
}
