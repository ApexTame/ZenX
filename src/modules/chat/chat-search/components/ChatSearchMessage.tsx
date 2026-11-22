import type { AnimationEvent, KeyboardEvent, MouseEvent } from 'react';
import { ChatUser } from '~/app/chat/Chat/ChatUser';
import { MessageTokens } from '~/app/chat/Chat/tokens/MessageTokens';
import { Tooltip } from '~/UI/Tooltip';
import type { SearchMessage } from '~/modules/chat/chat-search/useChatSearchPanel';
import type { EmoteMap } from '~/types/emotes';

interface MessageActions {
  onSeek: (seconds: number) => void;
  onCopy: (value: string, x: number, y: number) => void;
}

interface ChatSearchMessageProps extends MessageActions {
  entry: SearchMessage;
  emotes: EmoteMap;
  selected: boolean;
  onContext?: (id: string | null) => void;
}

export function ChatSearchMessage({
  entry,
  emotes,
  selected,
  onContext,
  onSeek,
  onCopy,
}: ChatSearchMessageProps): React.JSX.Element {
  const { message, time, seconds } = entry;
  const timestampTooltip = seconds === null ? new Date(message.createdAt).toLocaleString() : 'Jump to this moment';
  const className = `zenx-chat-search-message${onContext ? '' : ' context'}${selected ? ' selected' : ''}`;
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
      className={className}
      onClick={onContext ? handleClick : undefined}
      onContextMenu={handleCopy}
      tabIndex={onContext ? 0 : undefined}
      aria-expanded={onContext ? selected : undefined}
      onKeyDown={onContext ? handleKeyDown : undefined}
    >
      <Tooltip variant="chat" content={timestampTooltip}>
        {seconds === null ? (
          <span className="zenx-chat-search-time" onContextMenu={(event) => handleCopy(event, time)}>
            {time}
          </span>
        ) : (
          <button
            className="zenx-chat-search-time"
            onClick={() => onSeek(seconds)}
            onContextMenu={(event) => handleCopy(event, time)}
          >
            {time}
          </button>
        )}
      </Tooltip>
      <div className="zenx-chat-search-message-content">
        {message.reply && (
          <div className="zenx-chat-search-reply">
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
        {message.moderationState && <span className="zenx-chat-search-muted"> ({message.moderationState})</span>}
      </div>
    </div>
  );
}

interface ChatSearchContextProps extends MessageActions {
  messages: SearchMessage[];
  selectedId: string;
  closing: boolean;
  emotes: EmoteMap;
  onClose: () => void;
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
      className="zenx-chat-search-context-reveal"
      ref={revealWithoutAnimation}
      onAnimationEnd={closing ? undefined : revealAfterAnimation}
      inert={closing}
    >
      <div>
        <div className="zenx-chat-search-context">
          <div className="zenx-chat-search-context-title">
            <span>Surrounding messages</span>
            <button onClick={onClose}>Close</button>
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
