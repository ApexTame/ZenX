import { X } from 'lucide-react';
import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { cancelReply, getReply, subscribeToReply } from '~/app/chat/reply/replySession';

export function ReplyBar(): React.ReactPortal | null {
  const reply = useSyncExternalStore(subscribeToReply, getReply);
  const [portal] = useState(() => {
    const element = document.createElement('div');
    element.className = 'zenx-chat-reply-portal';
    return element;
  });

  useLayoutEffect(() => {
    if (!reply) return;

    const inputWrapper = document.querySelector<HTMLElement>('#chat-input-wrapper');
    if (!inputWrapper?.parentElement) return;

    inputWrapper.parentElement.insertBefore(portal, inputWrapper);

    return (): void => {
      portal.remove();
    };
  }, [portal, reply]);

  if (!reply) return null;

  return createPortal(
    <div className="zenx-chat-reply-bar">
      <div className="zenx-chat-reply-copy">
        <span>
          Replying to <span className="zenx-chat-reply-username">{reply.username}</span>
        </span>
        <span className="zenx-chat-reply-message">{reply.content}</span>
      </div>
      <button className="zenx-chat-reply-close" aria-label="Cancel reply" onClick={cancelReply}>
        <X />
      </button>
    </div>,
    portal,
  );
}
