import type { ModerationController } from '~/composables/useModeration';
import type { ChatEvent, ChatFeedItem } from '~/types/events';
import type { EmoteMap } from '~/types/emotes';
import type { UserCardRequest } from '~/types/userCard';
import { GiftedSubscriptions } from '~/app/chat/events/GiftedSubscriptions';
import { HostEvent } from '~/app/chat/events/HostEvent';
import { KicksEvent } from '~/app/chat/events/KicksEvent';
import { ModerationEvent } from '~/app/chat/events/ModerationEvent';
import { RewardEvent } from '~/app/chat/events/RewardEvent';
import { Subscription } from '~/app/chat/events/Subscription';
import { ChatMessage } from '~/app/chat/Chat/ChatMessage';
import { useChatFeature } from '~/composables/useChatFeature';
import { getVisibleChatFeed } from '~/common/chatFeed';

interface ChatListProps {
  items: ChatFeedItem[];
  moderation: ModerationController;
  emotes: EmoteMap;
  replayStartedAt?: number;
  onUserClick: (request: UserCardRequest) => void;
}

function renderEvent(event: ChatEvent): React.JSX.Element {
  if (event.kind === 'sub') return <Subscription event={event} />;
  if (event.kind === 'gift') return <GiftedSubscriptions event={event} />;
  if (event.kind === 'host') return <HostEvent event={event} />;
  if (event.kind === 'kicks') return <KicksEvent event={event} />;
  if (event.kind === 'reward') return <RewardEvent event={event} />;
  return <ModerationEvent event={event} />;
}

export function ChatList({
  items,
  moderation,
  emotes,
  replayStartedAt,
  onUserClick,
}: ChatListProps): React.JSX.Element {
  const viewerModerationEvents = useChatFeature('moderationEvents');
  const visibleItems = getVisibleChatFeed(items, moderation.access.canModerate || viewerModerationEvents);

  if (!visibleItems.length) {
    return <div className="zenx-chat-status">No chat messages yet.</div>;
  }

  return (
    <main className="zenx-chat-list">
      {visibleItems.map((item) => (
        <div key={`${item.kind}-${item.id}`} className="zenx-message">
          {item.kind === 'message' ? (
            <ChatMessage
              message={item.message}
              moderation={moderation}
              emotes={emotes}
              replayStartedAt={replayStartedAt}
              onUserClick={onUserClick}
            />
          ) : (
            renderEvent(item.event)
          )}
        </div>
      ))}
    </main>
  );
}
