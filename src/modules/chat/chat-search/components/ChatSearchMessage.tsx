import { memo } from 'react';
import type { AnimationEvent, KeyboardEvent, MouseEvent } from 'react';
import { ChatUser } from '~/app/chat/Chat/ChatUser';
import { MessageTokens } from '~/app/chat/Chat/tokens/MessageTokens';
import type { SearchMessage } from '~/modules/chat/chat-search/core/searchTypes';
import type { SearchPanelState } from '~/modules/chat/chat-search/hooks/useSearchPanel';
import type { EmoteMap } from '~/types/emotes';
import { Tooltip } from '~/UI/Tooltip';

interface ChatSearchMessageProps {
  entry: SearchMessage;
  emotes: EmoteMap;
  selected: boolean;
  onSeek?: SearchPanelState['seek'];
  onCopy: SearchPanelState['copy'];
  onContext?: (id: string | null) => void;
}

export const ChatSearchMessage = memo(function ChatSearchMessage({
  entry,
  emotes,
  selected,
  onContext,
  onSeek,
  onCopy,
}: ChatSearchMessageProps): React.JSX.Element {
  const { message, time, seconds } = entry;
  const canSeek = seconds !== null && onSeek !== undefined;
  const timestampTooltip = canSeek ? 'Jump to this moment' : new Date(message.createdAt).toLocaleString();
  const toggleContext = (): void => onContext?.(selected ? null : message.id);

  const handleClick = (event: MouseEvent<HTMLDivElement>): void => {
    if (event.target instanceof Element && event.target.closest('button, a')) return;
    if (window.getSelection()?.toString()) return;
    toggleContext();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    toggleContext();
  };

  const handleCopy = (event: MouseEvent<HTMLElement>, value = message.content): void => {
    event.preventDefault();
    event.stopPropagation();
    onCopy(value, event.clientX, event.clientY);
  };

  return (
    <div
      className="zenx-search-message"
      data-context={!onContext || undefined}
      data-selected={selected || undefined}
      onClick={onContext ? handleClick : undefined}
      onContextMenu={handleCopy}
      tabIndex={onContext ? 0 : undefined}
      aria-expanded={onContext ? selected : undefined}
      onKeyDown={onContext ? handleKeyDown : undefined}
    >
      <Tooltip variant="chat" content={timestampTooltip}>
        {!canSeek ? (
          <span className="timestamp" onContextMenu={(event) => handleCopy(event, time)}>
            {time}
          </span>
        ) : (
          <button
            type="button"
            className="timestamp"
            data-seekable=""
            onClick={() => onSeek(seconds)}
            onContextMenu={(event) => handleCopy(event, time)}
          >
            {time}
          </button>
        )}
      </Tooltip>
      <div className="message-body">
        {message.reply && (
          <div className="reply-preview">
            <span>Replying to {message.reply.username}: </span>
            <MessageTokens content={message.reply.content} emotes={emotes} />
          </div>
        )}
        <ChatUser
          sender={message.sender}
          onUsernameContextMenu={(event) => handleCopy(event, message.sender.username)}
        />{' '}
        <span>
          <MessageTokens content={message.content} emotes={emotes} />
        </span>
        {message.moderationState && <span className="muted-text"> ({message.moderationState})</span>}
      </div>
    </div>
  );
});

interface ChatSearchContextProps {
  messages: SearchMessage[];
  selectedId: string;
  closing: boolean;
  emotes: EmoteMap;
  onClose: () => void;
  onSeek: SearchPanelState['seek'];
  onCopy: SearchPanelState['copy'];
}

function revealWithoutAnimation(node: HTMLDivElement | null): void {
  if (node && getComputedStyle(node).animationName === 'none')
    node.scrollIntoView({ block: 'nearest', behavior: 'auto' });
}

function revealAfterAnimation(event: AnimationEvent<HTMLDivElement>): void {
  if (event.target === event.currentTarget)
    event.currentTarget.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

export function ChatSearchContext({
  messages,
  selectedId,
  closing,
  emotes,
  onClose,
  onSeek,
  onCopy,
}: ChatSearchContextProps): React.JSX.Element {
  return (
    <div
      className="zenx-search-context-reveal"
      ref={revealWithoutAnimation}
      onAnimationEnd={closing ? undefined : revealAfterAnimation}
      inert={closing}
    >
      <div>
        <div className="zenx-search-context">
          <div className="context-header">
            <span>Surrounding messages</span>
            <button type="button" onClick={onClose}>
              Close
            </button>
          </div>
          {messages.map((entry) => (
            <ChatSearchMessage
              key={entry.message.id}
              entry={entry}
              emotes={emotes}
              selected={entry.message.id === selectedId}
              onSeek={onSeek}
              onCopy={onCopy}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
