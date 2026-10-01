import type { ChatMessage } from '~/types/chat';
import { Badges } from '~/app/chat/badges/Badges';
import { useChatContext, useChatInteractions } from '~/app/chat/ChatContext';
import { useSevenTvUsernameStyle } from '~/composables/useSeventvCosmetics';
import { useTimestampSettings } from '~/composables/useTimestampSettings';
import { formatChatTimestamp } from '~/store/timestamps';

export function ChatMessageHeader({ message }: { message: ChatMessage }): React.JSX.Element {
  const { state } = useChatContext();
  const { onUserClick } = useChatInteractions();
  const usernameStyle = useSevenTvUsernameStyle(message.sender);
  const timestamps = useTimestampSettings();

  return (
    <>
      {timestamps.enabled && (
        <span className="zenx-chat-message-timestamp">
          {formatChatTimestamp(message.createdAt, timestamps.format, state.replaySource?.startedAt)}
        </span>
      )}
      <span className="zenx-chat-user">
        <Badges sender={message.sender} />
        <button
          className="zenx-chat-user-username"
          style={usernameStyle}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.stopPropagation();
            onUserClick({ sender: message.sender, x: event.clientX, y: event.clientY });
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            const bounds = event.currentTarget.getBoundingClientRect();
            onUserClick({ sender: message.sender, x: bounds.left, y: bounds.bottom });
          }}
        >
          {message.sender.username}
        </button>
        <span className="zenx-chat-message-separator">:</span>
      </span>
    </>
  );
}
