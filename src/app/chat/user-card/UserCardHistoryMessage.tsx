import type { UserCardMessage } from '~/types/user';
import type { KickChatSender } from '~/types/chat';
import type { EmoteMap } from '~/types/emotes';
import { Badges } from '~/app/chat/badges/Badges';
import { getModerationLabel } from '~/common/chat/moderation';
import { MessageTokens } from '~/app/chat/Chat/tokens/MessageTokens';
import { useSevenTvUsernameStyle } from '~/composables/useSeventvCosmetics';
import { formatChatTimestamp } from '~/store/timestamps';

interface UserCardHistoryMessageProps {
  message: UserCardMessage;
  sender: KickChatSender;
  emotes: EmoteMap;
}

export function UserCardHistoryMessage({ message, sender, emotes }: UserCardHistoryMessageProps): React.JSX.Element {
  const identity = message.sender ?? sender;
  const usernameStyle = useSevenTvUsernameStyle(identity);
  const moderationLabel = getModerationLabel(message.moderationState);
  return (
    <div className="zenx-user-card-message" data-deleted={message.moderationState ? '' : undefined}>
      <time className="zenx-user-card-message-timestamp">{formatChatTimestamp(message.createdAt, 'system')}</time>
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
