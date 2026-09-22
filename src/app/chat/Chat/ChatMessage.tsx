import type { ModerationController } from '~/composables/useModeration';
import type { CSSProperties } from 'react';
import type { ChatMessage as ChatMessageValue, KickChatSender, MentionClickHandler } from '~/types/chat';
import type { EmoteMap } from '~/types/emotes';
import type { HighlightMessageSettings, HighlightUsersSettings } from '~/types/highlight';
import type { UserCardRequest } from '~/types/user';
import { ActionBar } from '~/app/chat/ActionBar/ActionBar';
import { Badges } from '~/app/chat/badges/Badges';
import { MessageTokens } from '~/app/chat/Chat/tokens/MessageTokens';
import { getVisibleModerationState } from '~/common/chat/moderation';
import { formatChatTimestamp } from '~/store/timestamps';
import { useChatFeature } from '~/composables/useChatFeature';
import { useTimestampSettings } from '~/composables/useTimestampSettings';
import { useSevenTvUsernameStyle } from '~/composables/useSeventvCosmetics';
import { DragToModerate } from '~/modules/drag-to-moderate/DragToModerate';
import { getMessageHighlight } from '~/modules/highlight-users/highlightUsers';
import { getRoleMessageHighlight } from '~/modules/highlight-messages/highlightMessages';
import { InlineAutoMod } from '~/modules/inline-auto-mod/InlineAutoMod';
import { InlineModeration } from '~/modules/inline-moderation/InlineModeration';
import type { KickChatActions } from '~/common/chat/kickChatHook';
import { Tooltip } from '~/app/settings/components/Tooltip';

interface ChatMessageProps {
  message: ChatMessageValue;
  moderation: ModerationController;
  emotes: EmoteMap;
  replayStartedAt?: number;
  highlightSettings: HighlightUsersSettings | null;
  highlightMessageSettings: HighlightMessageSettings;
  currentUsername: string | null;
  zenxAccentColor: string;
  showModerationState: boolean;
  onUserClick: (request: UserCardRequest) => void;
  chatters: Map<string, KickChatSender>;
  onMentionClick: MentionClickHandler;
  chatActions: KickChatActions;
  isVod: boolean;
}

interface HighlightStyle extends CSSProperties {
  '--zenx-highlight-color'?: string;
}

function getModerationLabel(state: ChatMessageValue['moderationState']): string | null {
  if (state === 'deleted') return '(Deleted)';
  if (state === 'banned') return '(Banned)';
  if (state === 'timedout') return '(Timed out)';
  return null;
}

export function ChatMessage({
  message,
  moderation,
  emotes,
  replayStartedAt,
  highlightSettings,
  highlightMessageSettings,
  currentUsername,
  zenxAccentColor,
  showModerationState,
  onUserClick,
  chatters,
  onMentionClick,
  chatActions,
  isVod,
}: ChatMessageProps): React.JSX.Element {
  const usernameStyle = useSevenTvUsernameStyle(message.sender);
  const inlineAutoModEnabled = useChatFeature('inlineAutoMod');
  const clipPreviewsEnabled = useChatFeature('clipPreviews');
  const showAutoModeration = Boolean(message.autoModeration) && (moderation.access.canModerate || inlineAutoModEnabled);
  const moderationState = getVisibleModerationState(
    message.moderationState,
    message.autoModeration,
    showModerationState,
  );
  const moderationLabel = getModerationLabel(moderationState);
  const highlight =
    getMessageHighlight(message, highlightSettings, currentUsername, zenxAccentColor) ??
    getRoleMessageHighlight(message, highlightMessageSettings, currentUsername);
  const messageClassName = [
    'zenx-user-message',
    highlight ? 'user-highlight' : '',
    moderationState ? `deleted ${moderationState}` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const containerClassName = [
    'zenx-chat-message-container',
    highlight ? 'user-highlight' : '',
    message.keywordMatch ? 'keyword-match' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const containerStyle: HighlightStyle | undefined = highlight
    ? { '--zenx-highlight-color': highlight.color }
    : undefined;
  const dragToModerateEnabled = useChatFeature('dragToModerate');
  const timestamps = useTimestampSettings();
  const canDragToModerate = dragToModerateEnabled && moderation.canModerate(message);
  const replyPreview = message.reply && (
    <>
      Replying to <span className="zenx-chat-reply-username">{message.reply.username}</span>:{' '}
      <MessageTokens
        content={message.reply.content}
        emotes={emotes}
        chatters={chatters}
        onMentionClick={onMentionClick}
      />
    </>
  );
  const canOpenThread = !isVod || Boolean(message.reply?.threadId && message.reply.messageId);
  const replyTooltip =
    message.reply && !canOpenThread ? (
      <span className="zenx-chat-reply-tooltip">
        <span className="zenx-chat-reply-tooltip-username">{message.reply.username}</span>:{' '}
        <MessageTokens
          content={message.reply.content}
          emotes={emotes}
          chatters={chatters}
          onMentionClick={onMentionClick}
        />
      </span>
    ) : (
      'View thread'
    );

  const messageContent = (
    <div className="zenx-chat-message-background" tabIndex={0}>
      {message.keywordMatch && <span className="zenx-chat-keyword-label">Phrase Matched</span>}
      {!message.keywordMatch && highlight && <span className="zenx-chat-highlight-label">{highlight.label}</span>}
      <span className={messageClassName}>
        {message.reply && (
          <Tooltip content={replyTooltip} variant="chat">
            {!canOpenThread ? (
              <span className="zenx-chat-message-reply" tabIndex={0}>
                {replyPreview}
              </span>
            ) : (
              <button className="zenx-chat-message-reply" onClick={() => chatActions.openThread(message)}>
                {replyPreview}
              </button>
            )}
          </Tooltip>
        )}
        <InlineModeration message={message} moderation={moderation} />
        {timestamps.enabled && (
          <span className="zenx-chat-message-timestamp">
            {formatChatTimestamp(message.createdAt, timestamps.format, replayStartedAt)}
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
        <span className="zenx-chat-message-body">
          <MessageTokens
            content={message.content}
            emotes={emotes}
            chatters={chatters}
            onMentionClick={onMentionClick}
            showClipPreviews={clipPreviewsEnabled}
          />
        </span>
        {moderationLabel && (
          <>
            {' '}
            <span className="zenx-chat-message-moderated">{moderationLabel}</span>
          </>
        )}
        {showAutoModeration && message.autoModeration && <InlineAutoMod moderation={message.autoModeration} />}
        <ActionBar
          message={message}
          moderation={moderation}
          onReply={isVod ? undefined : () => chatActions.replyTo(message.id)}
        />
      </span>
    </div>
  );

  return (
    <div className={containerClassName} style={containerStyle}>
      {canDragToModerate ? (
        <DragToModerate
          busy={moderation.isBusy(message.id)}
          banned={message.moderationState === 'banned' && message.moderationActive !== false}
          onBan={() => moderation.ban(message)}
          onDelete={() => moderation.delete(message)}
          onTimeout={(minutes) => moderation.timeout(message, minutes)}
          onUnban={() => moderation.unban(message)}
        >
          {messageContent}
        </DragToModerate>
      ) : (
        messageContent
      )}
    </div>
  );
}
