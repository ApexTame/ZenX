import { useChatContext } from '~/app/chat/ChatContext';
import { useTimestampSettings } from '~/composables/useTimestampSettings';
import { formatChatTimestamp } from '~/store/timestamps';

export function ChatTimestamp({ createdAt }: { createdAt: string }): React.JSX.Element | null {
  const { state } = useChatContext();
  const timestamps = useTimestampSettings();
  if (!timestamps.enabled) return null;

  return (
    <span className="zenx-chat-message-timestamp">
      {formatChatTimestamp(createdAt, timestamps.format, state.replaySource?.startedAt)}
    </span>
  );
}
