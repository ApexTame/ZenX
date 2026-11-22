import { useChatContext } from '~/app/chat/ChatContext';
import { ChatSearchMessage } from '~/modules/chat/chat-search/components/ChatSearchMessage';
import type { ChatSearchPanelState } from '~/modules/chat/chat-search/useChatSearchPanel';
import type { ChatSearchUserHistory } from '~/modules/chat/chat-search/useChatSearchUserHistory';
import type { KickChatSender } from '~/types/chat';

const timestampFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });

interface ChatSearchUserMessagesProps {
  sender: KickChatSender;
  history: ChatSearchUserHistory;
  onCopy: ChatSearchPanelState['copy'];
  onSeek: ChatSearchPanelState['seek'];
}

export function ChatSearchUserMessages({
  sender,
  history,
  onCopy,
  onSeek,
}: ChatSearchUserMessagesProps): React.JSX.Element {
  const { settings } = useChatContext();
  const { messages } = history;

  return (
    <div className="zenx-chat-search-user-messages">
      <span className="zenx-chat-search-user-heading">
        {history.canViewHistory ? 'Channel history' : 'Recent messages'}
      </span>
      {history.loading ? (
        <span role="status">Loading channel history…</span>
      ) : (
        !messages.length && (
          <span className="zenx-chat-search-muted">
            {history.canViewHistory
              ? 'No channel messages found for this user.'
              : 'No messages from this user have been collected in this tab yet.'}
          </span>
        )
      )}
      {messages.map((message) => (
        <ChatSearchMessage
          key={message.id}
          entry={{
            message: { ...message, sender: message.sender ?? sender, reply: message.reply ?? null },
            time: timestampFormat.format(new Date(message.createdAt)),
            seconds: null,
          }}
          selected={false}
          emotes={settings.emotes}
          onCopy={onCopy}
          onSeek={onSeek}
        />
      ))}
      {history.loadingMore && (
        <span className="zenx-chat-search-user-history-status" role="status">
          Loading older messages…
        </span>
      )}
      {!history.loading &&
        !history.loadingMore &&
        !history.hasMore &&
        messages.length > 0 &&
        history.canViewHistory && (
          <span className="zenx-chat-search-user-history-status">Beginning of available history</span>
        )}
    </div>
  );
}
