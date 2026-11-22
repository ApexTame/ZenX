import { useChatContext, useOptionalChatDisplay } from '~/app/chat/ChatContext';
import { formatChatTimestamp, getTimestampVisibility, normalizeTimestampFormat } from '~/store/timestamps';
import { readModuleSetting } from '~/db/moduleSettings';

export function ChatTimestamp({ createdAt }: { createdAt: string }): React.JSX.Element | null {
  const { state } = useChatContext();
  const display = useOptionalChatDisplay();
  const enabled = display ? display.timestamps.enabled : getTimestampVisibility();
  if (!enabled) return null;
  const format = display ? display.timestamps.format : normalizeTimestampFormat(readModuleSetting('timestamp-format'));

  return (
    <span className="zenx-chat-message-timestamp">
      {formatChatTimestamp(createdAt, format, state.replaySource?.startedAt)}
    </span>
  );
}
