import type { ChatMessage } from '~/types/chat';
import { MessageTokens } from '~/app/chat/Chat/tokens/MessageTokens';
import { useChatContext, useOptionalChatDisplay } from '~/app/chat/ChatContext';
import ReplyIcon from '~/assets/Icons/ActionIcons/ReplyIcon';
import { Tooltip } from '~/UI/Tooltip';

export function ChatReply({ message }: { message: ChatMessage }): React.JSX.Element | null {
  const { chatActions, state, settings } = useChatContext();
  const delegatedTooltips = Boolean(useOptionalChatDisplay()?.delegatedTooltips);
  const reply = message.reply;
  if (!reply) return null;

  const canOpenThread = !state.replaySource || Boolean(reply.threadId && reply.messageId);
  const preview = (
    <>
      <ReplyIcon className="zenx-reply-icon" aria-hidden="true" />
      Replying to <span className="zenx-reply-username">{reply.username}</span>:{' '}
      <MessageTokens
        interactiveMentions={!canOpenThread}
        interactiveLinks={!canOpenThread}
        content={reply.content}
        emotes={settings.emotes}
      />
    </>
  );

  if (canOpenThread && delegatedTooltips) {
    return (
      <button
        type="button"
        className="zenx-reply-part"
        data-zenx-tip="View thread"
        onClick={() => chatActions.openThread(message)}
      >
        {preview}
      </button>
    );
  }

  const tooltip = canOpenThread ? (
    'View thread'
  ) : (
    <span className="zenx-reply-tooltip">
      <span className="zenx-reply-tooltip-username">{reply.username}</span>:{' '}
      <MessageTokens interactiveMentions content={reply.content} emotes={settings.emotes} />
    </span>
  );

  return (
    <Tooltip content={tooltip} variant="chat">
      {canOpenThread ? (
        <button type="button" className="zenx-reply-part" onClick={() => chatActions.openThread(message)}>
          {preview}
        </button>
      ) : (
        <span className="zenx-reply-part" tabIndex={0}>
          {preview}
        </span>
      )}
    </Tooltip>
  );
}
