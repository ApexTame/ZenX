import { memo, useMemo } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { ChatMessage as ChatMessageValue } from '~/types/chat';
import { ActionBar } from '~/app/chat/ActionBar/ActionBar';
import { ChatAutoMod } from '~/app/chat/Chat/ChatAutoMod';
import { ChatReply } from '~/app/chat/Chat/ChatReply';
import { ChatUser } from '~/app/chat/Chat/ChatUser';
import { MessageTokens } from '~/app/chat/Chat/tokens/MessageTokens';
import { useChatContext, useOptionalChatDisplay } from '~/app/chat/ChatContext';
import { getContrastColor } from '~/common/color';
import { formatChatTimestamp } from '~/store/timestamps';
import { DragToModerate } from '~/modules/chat/drag-to-moderate/components/DragToModerate';
import { getMessageHighlight } from '~/modules/chat/highlight-users/highlightUsers';
import { getRoleMessageHighlight } from '~/modules/chat/highlight-messages/highlightMessages';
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
  '--zenx-highlight-contrast'?: string;
}

function getModerationLabel(state: ChatMessageValue['moderationState']): string | null {
  if (state === 'deleted') return '(Deleted)';
  if (state === 'banned') return '(Banned)';
  if (state === 'timedout') return '(Timed out)';
  return null;
}

export function ModerationLabel({ state }: { state: ChatMessageValue['moderationState'] }): React.JSX.Element {
  return (
    <>
      {' '}
      <span className="zenx-chat-message-moderated">{getModerationLabel(state)}</span>
    </>
  );
}

export const ChatMessage = memo(function ChatMessage({
  message,
  active = false,
  showModerationState,
  messageId = message.id,
  children,
}: ChatMessageProps): React.JSX.Element {
  const { moderation, settings, chatActions, state } = useChatContext();
  const display = useOptionalChatDisplay();
  const canModerateMessage = moderation.canModerate(message);
  const canDragToModerate = Boolean(display?.dragToModerate) && canModerateMessage;
  const moderationState = showModerationState ? message.moderationState : undefined;
  const currentUsername = settings.currentUser?.username ?? null;
  const highlight = useMemo(
    () =>
      getMessageHighlight(message, settings.highlights, currentUsername, settings.accentColor) ??
      getRoleMessageHighlight(message, settings.messageHighlights, currentUsername),
    [currentUsername, message, settings.accentColor, settings.highlights, settings.messageHighlights],
  );

  const containerStyle: HighlightStyle | undefined = highlight
    ? { '--zenx-highlight-color': highlight.color, '--zenx-highlight-contrast': getContrastColor(highlight.color) }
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
        <span className="zenx-chat-message-keyword-label">{message.keywordMatch.label || 'Phrase matched'}</span>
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
        {moderationState && <ModerationLabel state={moderationState} />}
        {showModerationState && message.autoModeration && <ChatAutoMod moderation={message.autoModeration} />}
      </span>
      {moderation.failure?.messageId === message.id && <span role="alert">{moderation.failure.detail}</span>}
      {active && (
        <ActionBar
          message={message}
          moderation={moderation}
          onDelete={onDelete}
          onPin={messageId ? () => moderation.pin(message) : undefined}
          onReply={!state.replaySource && messageId ? () => chatActions.replyTo(message) : undefined}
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
