import type { ChatMessage } from '~/types/chat';
import { MessageTokens } from '~/app/chat/Chat/tokens/MessageTokens';
import { useChatContext } from '~/app/chat/ChatContext';
import { Tooltip } from '~/app/settings/components/Tooltip';

export function ChatReply({ message }: { message: ChatMessage }): React.JSX.Element | null {
  const { chatActions, isVod, settings } = useChatContext();
  const reply = message.reply;
  if (!reply) return null;

  const canOpenThread = !isVod || Boolean(reply.threadId && reply.messageId);
  const preview = (
    <>
      Replying to <span className="zenx-chat-reply-username">{reply.username}</span>:{' '}
      <MessageTokens interactiveMentions content={reply.content} emotes={settings.emotes} />
    </>
  );
  const tooltip = canOpenThread ? (
    'View thread'
  ) : (
    <span className="zenx-chat-reply-tooltip">
      <span className="zenx-chat-reply-tooltip-username">{reply.username}</span>:{' '}
      <MessageTokens interactiveMentions content={reply.content} emotes={settings.emotes} />
    </span>
  );

  return (
    <Tooltip content={tooltip} variant="chat">
      {canOpenThread ? (
        <button className="zenx-chat-message-reply" onClick={() => chatActions.openThread(message)}>
          {preview}
        </button>
      ) : (
        <span className="zenx-chat-message-reply" tabIndex={0}>
          {preview}
        </span>
      )}
    </Tooltip>
  );
}
