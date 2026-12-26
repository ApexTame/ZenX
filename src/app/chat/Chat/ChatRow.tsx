import { memo } from 'react';
import type { ChatFeedItem } from '~/types/events';
import { ChatEvent } from '~/app/chat/Chat/ChatEvent';
import { ChatMessage } from '~/app/chat/Chat/ChatMessage';

interface ChatRowProps {
  rowKey: string;
  item: ChatFeedItem;
  active: boolean;
  alt: boolean;
  firstRow: boolean;
  showModerationState: boolean;
  firstLive: boolean;
}

export const ChatRow = memo(function ChatRow({
  rowKey,
  item,
  active,
  alt,
  firstRow,
  showModerationState,
  firstLive,
}: ChatRowProps): React.JSX.Element {
  return (
    <div
      className="zenx-message"
      data-row-key={rowKey}
      data-alt={alt ? '' : undefined}
      data-first-row={firstRow ? '' : undefined}
    >
      {firstLive && (
        <div className="zenx-chat-new-messages">
          <span>New messages</span>
        </div>
      )}
      {item.kind === 'message' ? (
        <ChatMessage message={item.message} active={active} showModerationState={showModerationState} />
      ) : (
        <ChatEvent event={item.event} showModerationState={showModerationState} />
      )}
    </div>
  );
});
