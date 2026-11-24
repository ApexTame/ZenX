import { ChatTimestamp } from '~/app/chat/Chat/ChatTimestamp';
import { ChatUser } from '~/app/chat/Chat/ChatUser';
import { MessageTokens } from '~/app/chat/Chat/tokens/MessageTokens';
import { useChatInteractions } from '~/app/chat/ChatContext';
import { formatLogAction } from '~/modules/chat/mod-logger/modLogEntries';
import type { ModerationLogEntry } from '~/modules/chat/mod-logger/modLogEntries';
import type { EmoteMap } from '~/types/emotes';

export function ModLogRow({ entry, emotes }: { entry: ModerationLogEntry; emotes: EmoteMap }): React.JSX.Element {
  const { onMentionClick } = useChatInteractions();
  const message = 'message' in entry ? entry.message : null;
  const username = 'username' in entry ? entry.username : null;
  const moderator = 'moderator' in entry ? entry.moderator : null;
  const action = entry.kind === 'deleted' ? 'Deleted' : formatLogAction(entry);
  const actor = moderator ? ` by ${moderator}` : entry.kind === 'deleted' && entry.autoModeration ? ' by AutoMod' : '';
  const receivedAt = new Date(entry.receivedAt);

  return (
    <div
      className="zenx-mod-logger-row"
      data-kind={entry.kind}
      role="listitem"
      title={`Received ${receivedAt.toLocaleString()}`}
    >
      <span className="zenx-user-message" data-deleted={message ? '' : undefined}>
        <ChatTimestamp createdAt={receivedAt.toISOString()} />
        {message ? (
          <ChatUser sender={message.sender} />
        ) : username ? (
          <span className="zenx-chat-user">
            <button
              type="button"
              className="zenx-chat-user-username"
              onClick={(event) => {
                const bounds = event.currentTarget.getBoundingClientRect();
                onMentionClick(username, bounds.left, bounds.bottom);
              }}
            >
              {username}
            </button>
            <span className="zenx-chat-message-separator">:</span>
          </span>
        ) : null}
        {'message' in entry && (
          <>
            <span className="zenx-chat-message-body">
              {message ? (
                <MessageTokens interactiveMentions content={message.content || '(empty message)'} emotes={emotes} />
              ) : (
                'No captured message'
              )}
            </span>{' '}
          </>
        )}
        <span className="zenx-chat-message-moderated">
          ({action}
          {actor})
        </span>
      </span>
    </div>
  );
}
