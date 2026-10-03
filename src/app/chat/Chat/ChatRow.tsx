import { memo } from 'react';
import type { ChatFeedItem } from '~/types/events';
import { ChatEvent } from '~/app/chat/Chat/ChatEvent';
import { ChatMessage } from '~/app/chat/Chat/ChatMessage';

export const ChatRow = memo(function ChatRow({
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
