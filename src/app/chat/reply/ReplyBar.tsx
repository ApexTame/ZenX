import ReplyIcon from '~/assets/Icons/ActionIcons/ReplyIcon';
import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import { cancelReply, getReply, subscribeToReply } from '~/app/chat/reply/replySession';
import { formatChatTimestamp } from '~/common/messages';
import { useTimestampSettings } from '~/composables/useTimestampSettings';
import { MessageTokens } from '~/app/chat/Chat/tokens/MessageTokens';
import type { EmoteMap } from '~/types/emotes';

interface ReplyBarProps {
  replayStartedAt?: number;
  emotes: EmoteMap;
}

export function ReplyBar({ replayStartedAt, emotes }: ReplyBarProps): React.ReactPortal | null {
  const reply = useSyncExternalStore(subscribeToReply, getReply);
  const timestamps = useTimestampSettings();
  const [portal] = useState(() => {
    const element = document.createElement('div');
    element.className = 'zenx-chat-reply-portal';
    return element;
  });

  useLayoutEffect(() => {
    if (!reply) return;

    const inputWrapper = document.querySelector<HTMLElement>('#chat-input-wrapper');
    if (!inputWrapper?.parentElement) return;

    const composer = inputWrapper.parentElement;
    composer.classList.add('zenx-chat-reply-composer');
    composer.insertBefore(portal, inputWrapper);

    return (): void => {
      portal.remove();
      composer.classList.remove('zenx-chat-reply-composer');
    };
  }, [portal, reply]);

  if (!reply) return null;

  return createPortal(
    <div className="zenx-chat-reply-bar">
      <div className="zenx-chat-reply-context">
        <span className="zenx-chat-reply-title">
          <ReplyIcon />
          Replying to {reply.username}:
        </span>
        <span className="zenx-chat-reply-message">
          {timestamps.enabled && (
            <span className="zenx-chat-reply-timestamp">
              {formatChatTimestamp(reply.createdAt, timestamps.format, replayStartedAt)}
            </span>
          )}
          <span className="zenx-chat-reply-username" style={{ color: reply.color }}>
            {reply.username}
          </span>
          <span className="zenx-chat-reply-separator">: </span>
          <span className="zenx-chat-reply-content">
            <MessageTokens content={reply.content} emotes={emotes} />
          </span>
        </span>
      </div>
      <button className="zenx-chat-reply-close" aria-label="Cancel reply" onClick={cancelReply}>
        <CloseIcon />
      </button>
    </div>,
    portal,
  );
}
