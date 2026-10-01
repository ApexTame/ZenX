import { memo } from 'react';
import type { ChatFeedItem } from '~/types/events';
import { useChatContext, useChatItems, useFirstLiveMessageId } from '~/app/chat/ChatContext';
import { ChatEvent } from '~/app/chat/Chat/ChatEvent';
import { ChatMessage } from '~/app/chat/Chat/ChatMessage';
import { useChatFeature } from '~/composables/useChatFeature';
import { getVisibleChatFeed } from '~/common/chat/chatFeed';
import { useBlockedContent } from '~/modules/blocked-content/useBlockedContent';

interface ChatListProps {
  items: ChatFeedItem[];
}

const ChatRow = memo(function ChatRow({
  item,
  showModerationState,
  firstLive,
}: {
  item: ChatFeedItem;
  showModerationState: boolean;
  firstLive: boolean;
}): React.JSX.Element {
  return (
    <div className="zenx-message">
      {firstLive && (
        <div className="zenx-new-messages">
          <span>New messages</span>
        </div>
      )}
      {item.kind === 'message' ? (
        <ChatMessage message={item.message} showModerationState={showModerationState} />
      ) : (
        <ChatEvent event={item.event} />
      )}
    </div>
  );
});

export function ChatList({ items }: ChatListProps): React.JSX.Element {
  const { moderation, timeline, isVod, settings } = useChatContext();
  const isBlocked = useBlockedContent(settings.emotes);
  const viewerModerationEvents = useChatFeature('moderationEvents');
  const showModerationState = moderation.access.canModerate || viewerModerationEvents;
  const firstLiveMessageId = useFirstLiveMessageId(timeline);
  const sessionItems = useChatItems(timeline);
  let reachedLiveMessages = false;
  let firstVisibleLiveMessageId: string | null = null;
  for (const item of sessionItems) {
    if (item.kind === 'message') {
      if (item.id === firstLiveMessageId) reachedLiveMessages = true;
      if (isBlocked(item.message)) continue;
      if (reachedLiveMessages) {
        firstVisibleLiveMessageId = item.id;
        break;
      }
    }
  }
  const visibleItems = getVisibleChatFeed(items, showModerationState).filter(
    (item) => item.kind !== 'message' || !isBlocked(item.message),
  );
  return (
    <main className={`zenx-chat-list${isVod ? ' vod' : ''}`}>
      {visibleItems.map((item) => (
        <ChatRow
          key={`${item.kind}-${item.id}`}
          item={item}
          showModerationState={showModerationState}
          firstLive={!isVod && item.kind === 'message' && item.id === firstVisibleLiveMessageId}
        />
      ))}
    </main>
  );
}
