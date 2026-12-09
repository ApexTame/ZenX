import { useMemo } from 'react';
import { useChannelEmotes } from '~/composables/useEmotes';
import { useChatSession } from '~/composables/chat/useChatSession';
import { useChatUserCard } from '~/composables/chat/useChatUserCard';
import { useToggleSetting } from '~/composables/useModuleSetting';
import { useTimestampSettings } from '~/composables/useTimestampSettings';
import { SubscriberBadgeProvider } from '~/app/chat/badges/Badges';
import { ChatContext, ChatDisplayContext, ChatInteractionsContext } from '~/app/chat/ChatContext';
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

  const timestamps = useTimestampSettings();
  const usernamePaints = useToggleSetting('username-paints', true);
  const sevenTvBadges = useToggleSetting('seven-tv-badges', true);
  const showAllBadges = useToggleSetting('badge-display');
  const dragToModerate = useToggleSetting('drag-to-moderate');
  const replayStartedAt = state.replaySource?.startedAt;
  const display = useMemo(
    () => ({
      timestamps,
      replayStartedAt,
      delegatedTooltips: false,
      usernamePaints,
      sevenTvBadges,
      showAllBadges,
      dragToModerate,
    }),
    [dragToModerate, replayStartedAt, sevenTvBadges, showAllBadges, timestamps, usernamePaints],
  );
  const isVod = route.kind === 'vod';
  const context = useMemo(() => ({ ...session, host, chatActions, isVod }), [chatActions, host, isVod, session]);
  const interactions = useMemo(
    () => ({ onUserClick: userCard.setUserCard, onMentionClick: userCard.openUserCard }),
    [userCard.openUserCard, userCard.setUserCard],
  );

  return (
    <ChatContext value={context}>
      <ChatInteractionsContext value={interactions}>
        <ChatDisplayContext value={display}>
          <SubscriberBadgeProvider badges={state.subscriberBadges}>
            <ChatViewport />
            <ChatExtensions modules={chatModules} />
            {userCard.userCard && (
              <UserCard
                key={userCard.userCard.sender.id}
                request={userCard.userCard}
                onClose={userCard.closeUserCard}
              />
            )}
          </SubscriberBadgeProvider>
        </ChatDisplayContext>
      </ChatInteractionsContext>
    </ChatContext>
  );
}
