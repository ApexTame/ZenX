import { useChatContext } from '~/app/chat/ChatContext';
import { ChatSearchMessage } from '~/modules/chat/chat-search/components/ChatSearchMessage';
import type { SearchPanelState } from '~/modules/chat/chat-search/hooks/useSearchPanel';
import type { UserHistoryState } from '~/modules/chat/chat-search/hooks/useUserHistory';
import type { KickChatSender } from '~/types/chat';

const timestampFormatter = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

interface ChatSearchUserMessagesProps {
  sender: KickChatSender;
  history: UserHistoryState;
  onCopy: SearchPanelState['copy'];
  onSeek: SearchPanelState['seek'];
}

export function ChatSearchUserMessages({
  sender,
  history,
  onCopy,
  onSeek,
}: ChatSearchUserMessagesProps): React.JSX.Element {
  const { settings } = useChatContext();
  const { messages } = history;
  const reachedBeginning =
    !history.error &&
    !history.loading &&
    !history.loadingMore &&
    !history.hasMore &&
    messages.length > 0 &&
    history.canViewHistory;

  const emptyMessage = history.canViewHistory
    ? 'No message history found for this user.'
    : 'No messages from this user have been collected in this tab yet.';

  return (
    <div className="user-messages">
      <span className="messages-heading">{history.canViewHistory ? 'Message history' : 'Recent messages'}</span>
      {history.loading && <span role="status">Loading Message history…</span>}
      {!history.error && !history.loading && !messages.length && <span className="muted-text">{emptyMessage}</span>}
      {messages.map((message) => {
        const time = Date.parse(message.createdAt);
        return (
          <ChatSearchMessage
            key={message.id}
            entry={{
              message: { ...message, sender: message.sender ?? sender, reply: message.reply ?? null },
              time: Number.isFinite(time) ? timestampFormatter.format(time) : 'Unknown time',
              seconds: null,
            }}
            selected={false}
            emotes={settings.emotes}
            onCopy={onCopy}
            onSeek={onSeek}
          />
        );
      })}
      {history.error && (
        <div className="history-status" role="alert">
          Could not load message history.{' '}
          <button type="button" onClick={history.retry}>
            Retry
          </button>
        </div>
      )}
      {history.loadingMore && (
        <span className="history-status" role="status">
          Loading older messages…
        </span>
      )}
      {reachedBeginning && <span className="history-status">Beginning of available history</span>}
    </div>
  );
}
