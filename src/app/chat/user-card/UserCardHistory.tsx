import LoadingIcon from '~/assets/Icons/ControlIcons/LoadingIcon';
import { useMemo } from 'react';
import { formatUserCardDate, getUserCardDateKey } from '~/app/chat/user-card/userCardModel';
import { useChatContext } from '~/app/chat/ChatContext';
import { useUserCardContext } from '~/app/chat/user-card/UserCardContext';
import { useUserCardHistoryScroll } from '~/app/chat/user-card/useUserCardHistoryScroll';
import { UserCardHistoryMessage } from '~/app/chat/user-card/UserCardHistoryMessage';
import type { UserCardMessage } from '~/types/user';

interface MessageGroup {
  key: string;
  label: string;
  live: boolean;
  messages: UserCardMessage[];
}

export function UserCardHistory(): React.JSX.Element {
  const { request, history } = useUserCardContext();
  const { settings } = useChatContext();
  const sender = request.sender;
  const emotes = settings.emotes;
  const { messages, loading, loadingMore } = history;
  const { messagesElement, loadOlderMessages } = useUserCardHistoryScroll(history);
  const groups = useMemo(() => {
    const grouped: MessageGroup[] = [];
    messages.forEach((message) => {
      const key = message.session ? 'live' : getUserCardDateKey(message.createdAt);
      const previous = grouped.at(-1);
      if (previous?.key === key) {
        previous.messages.push(message);
        return;
      }
      grouped.push({
        key,
        label: message.session ? 'Live' : formatUserCardDate(key),
        live: message.session === true,
        messages: [message],
      });
    });
    return grouped;
  }, [messages]);

  return (
    <div className="zenx-user-card-timeline">
      <div
        ref={messagesElement}
        className="zenx-user-card-timeline-list"
        onScroll={(event) => loadOlderMessages(event.currentTarget)}
      >
        {loading && !messages.length && <span className="zenx-user-card-timeline-empty">Loading message history…</span>}
        {!loading && !messages.length && <span className="zenx-user-card-timeline-empty">No messages found.</span>}
        {groups.map((group) => (
          <div key={group.key}>
            <div className="zenx-user-card-timeline-date" data-live={group.live || undefined}>
              <span>{group.label}</span>
            </div>
            {group.messages.map((message) => (
              <UserCardHistoryMessage key={message.id} message={message} sender={sender} emotes={emotes} />
            ))}
          </div>
        ))}
      </div>
      {loadingMore && (
        <span className="zenx-user-card-timeline-loader" aria-label="Loading older messages">
          <LoadingIcon />
        </span>
      )}
    </div>
  );
}
