import { memo } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { ChatMessage as ChatMessageValue } from '~/types/chat';
import { ActionBar } from '~/app/chat/ActionBar/ActionBar';
import { ChatReply } from '~/app/chat/Chat/ChatReply';
import { ChatUser } from '~/app/chat/Chat/ChatUser';
import { MessageTokens } from '~/app/chat/Chat/tokens/MessageTokens';
import { useChatContext, useOptionalChatDisplay } from '~/app/chat/ChatContext';
import { getVisibleModerationState } from '~/common/chat/moderation';
import { formatChatTimestamp } from '~/store/timestamps';
import { DragToModerate } from '~/modules/chat/drag-to-moderate/components/DragToModerate';
import { getMessageHighlight } from '~/modules/chat/highlight-users/highlightUsers';
import { getRoleMessageHighlight } from '~/modules/chat/highlight-messages/highlightMessages';
import { InlineAutoMod } from '~/modules/chat/inline-auto-mod/components/InlineAutoMod';
import { InlineModeration } from '~/modules/chat/inline-moderation/components/InlineModeration';

interface ChatMessageProps {
  message: ChatMessageValue;
  active?: boolean;
  showModerationState: boolean;
  messageId?: string | null;
  children?: ReactNode;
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

export const ChatMessage = memo(function ChatMessage({
  message,
  active = false,
  showModerationState,
  messageId = message.id,
  children,
}: ChatMessageProps): React.JSX.Element {
  const { moderation, settings, chatActions, isVod } = useChatContext();
  const display = useOptionalChatDisplay();
  const inlineAutoModEnabled = Boolean(display?.inlineAutoMod);
  const clipPreviewsEnabled = Boolean(display?.clipPreviews);
  const dragToModerateEnabled = Boolean(display?.dragToModerate);
  const showAutoModeration = Boolean(message.autoModeration) && (moderation.access.canModerate || inlineAutoModEnabled);
  const moderationState = getVisibleModerationState(
    message.moderationState,
    message.autoModeration,
    showModerationState,
  );
  const moderationLabel = getModerationLabel(moderationState);
  const currentUsername = settings.currentUser?.username ?? null;
  const highlight =
    getMessageHighlight(message, settings.highlights, currentUsername, settings.accentColor) ??
    getRoleMessageHighlight(message, settings.messageHighlights, currentUsername);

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
  const canDragToModerate = dragToModerateEnabled && moderation.canModerate(message);
  const onDelete = messageId ? () => moderation.delete(message) : undefined;
  const timestamps = display?.timestamps;
  const formattedTime = timestamps?.enabled
    ? formatChatTimestamp(message.createdAt, timestamps.format, display?.replayStartedAt)
    : '';

  const row = (
    <div className={containerClassName} style={containerStyle} tabIndex={0}>
      {message.keywordMatch && <span className="zenx-chat-keyword-label">Phrase Matched</span>}
      {!message.keywordMatch && highlight && <span className="zenx-chat-highlight-label">{highlight.label}</span>}
      <span className={messageClassName}>
        {message.reply && <ChatReply message={message} />}
        {display?.inlineModeration && (
          <InlineModeration message={message} moderation={moderation} onDelete={onDelete} />
        )}
        {formattedTime && <span className="zenx-chat-message-timestamp">{formattedTime}</span>}
        <ChatUser sender={message.sender} />
        <span className="zenx-chat-message-body">
          {children ?? (
            <MessageTokens
              interactiveMentions
              content={message.content}
              emotes={settings.emotes}
              showClipPreviews={clipPreviewsEnabled}
            />
          )}
        </span>
        {moderationLabel && (
          <>
            {' '}
            <span className="zenx-chat-message-moderated">{moderationLabel}</span>
          </>
        )}
        {showAutoModeration && message.autoModeration && <InlineAutoMod moderation={message.autoModeration} />}
      </span>
      {active && (
        <ActionBar
          message={message}
          moderation={moderation}
          onDelete={onDelete}
          onPin={messageId ? () => moderation.pin(message) : undefined}
          onReply={!isVod && messageId ? () => chatActions.replyTo(message) : undefined}
        />
      )}
    </div>
  );

  if (!canDragToModerate) return row;

  return (
    <DragToModerate
      busy={moderation.isBusy(message.id)}
      banned={message.moderationState === 'banned' && message.moderationActive !== false}
      onBan={() => moderation.ban(message)}
      onDelete={onDelete}
      onTimeout={(minutes) => moderation.timeout(message, minutes)}
      onUnban={() => moderation.unban(message)}
    >
      {row}
    </DragToModerate>
  );
});
