import type { UserCardMessage } from '~/types/user';
import type { KickChatSender } from '~/types/chat';
import type { EmoteMap } from '~/types/emotes';
import { Badges } from '~/app/chat/badges/Badges';
import { getModerationLabel } from '~/common/chat/moderation';
import { MessageTokens } from '~/app/chat/Chat/tokens/MessageTokens';
import { useSevenTvUsernameStyle } from '~/composables/useSeventvCosmetics';

const messageTimeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

interface UserCardHistoryMessageProps {
  message: UserCardMessage;
  sender: KickChatSender;
  emotes: EmoteMap;
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return messageTimeFormat.format(date);
}

export function UserCardHistoryMessage({ message, sender, emotes }: UserCardHistoryMessageProps): React.JSX.Element {
  const identity = message.sender ?? sender;
  const usernameStyle = useSevenTvUsernameStyle(identity);
  const moderationLabel = getModerationLabel(message.moderationState);
  return (
    <div className="zenx-user-card-message" data-deleted={message.moderationState ? '' : undefined}>
      <time className="zenx-user-card-message-timestamp">{formatTime(message.createdAt)}</time>
      <span className="zenx-user-card-message-line">
        <span className="zenx-chat-user">
          <Badges sender={identity} />
          <span className="zenx-chat-user-username" style={usernameStyle}>
            {identity.username}
          </span>
        </span>
        <span className="zenx-user-card-message-separator">: </span>
        <span className="zenx-user-card-message-content">
          <MessageTokens interactiveMentions content={message.content} emotes={emotes} />
        </span>
        {moderationLabel && <span className="zenx-user-card-message-moderated"> {moderationLabel}</span>}
      </span>
    </div>
  );
}
