import { memo } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { ChatMessage as ChatMessageValue } from '~/types/chat';
import { ActionBar } from '~/app/chat/ActionBar/ActionBar';
import { ChatReply } from '~/app/chat/Chat/ChatReply';
import { ChatUser } from '~/app/chat/Chat/ChatUser';
import { MessageTokens } from '~/app/chat/Chat/tokens/MessageTokens';
import { useChatContext, useOptionalChatDisplay } from '~/app/chat/ChatContext';
import { getVisibleModerationState } from '~/common/chat/moderation';
import { useToggleSetting } from '~/composables/useModuleSetting';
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
  const canModerateMessage = moderation.canModerate(message);
  const canDragToModerate = useToggleSetting(canModerateMessage ? 'drag-to-moderate' : undefined) && canModerateMessage;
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

  const containerStyle: HighlightStyle | undefined = highlight
    ? { '--zenx-highlight-color': highlight.color }
    : undefined;
  const onDelete = messageId ? () => moderation.delete(message) : undefined;
  const timestamps = display?.timestamps;
  const formattedTime = timestamps?.enabled
    ? formatChatTimestamp(message.createdAt, timestamps.format, display?.replayStartedAt)
    : '';

  const row = (
    <div
      className="zenx-chat-message-container"
      data-user-highlight={highlight ? '' : undefined}
      data-keyword-match={message.keywordMatch || undefined}
      style={containerStyle}
      tabIndex={0}
    >
      {message.keywordMatch && (
        <span className="zenx-chat-message-keyword-label">{message.keywordMatch.label || 'Phrase Matched'}</span>
      )}
      {!message.keywordMatch && highlight && (
        <span className="zenx-chat-message-highlight-label">{highlight.label}</span>
      )}
      <span
        className="zenx-user-message"
        data-user-highlight={highlight ? '' : undefined}
        data-deleted={moderationState ? '' : undefined}
        data-moderation={moderationState ?? undefined}
      >
        {message.reply && <ChatReply message={message} />}
        {canModerateMessage && <InlineModeration message={message} moderation={moderation} onDelete={onDelete} />}
        {formattedTime && <span className="zenx-chat-message-timestamp">{formattedTime}</span>}
        <ChatUser sender={message.sender} />
        <span className="zenx-chat-message-body">
          {children ?? (
            <MessageTokens interactiveMentions showUrlPreviews content={message.content} emotes={settings.emotes} />
          )}
        </span>
        {moderationLabel && (
          <>
            {' '}
            <span className="zenx-chat-message-moderated">{moderationLabel}</span>
          </>
        )}
        {message.autoModeration && (
          <InlineAutoMod moderation={message.autoModeration} canModerate={moderation.access.canModerate} />
        )}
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
