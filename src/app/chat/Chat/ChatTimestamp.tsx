import { useChatDisplay } from '~/app/chat/ChatContext';
import { formatChatTimestamp } from '~/store/timestamps';

export function ChatTimestamp({ createdAt }: { createdAt: string }): React.JSX.Element | null {
  const { timestamps, replayStartedAt } = useChatDisplay();
  if (!timestamps.enabled) return null;

  return (
    <span className="zenx-chat-message-timestamp">
      {formatChatTimestamp(createdAt, timestamps.format, replayStartedAt)}
    </span>
  );
}
