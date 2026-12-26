import { useEffect, useState } from 'react';
import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import { ChatSearchContext, ChatSearchMessage } from '~/modules/chat/chat-search/components/ChatSearchMessage';
import type { SearchMessage } from '~/modules/chat/chat-search/core/searchTypes';
import { useSearchScroll } from '~/modules/chat/chat-search/hooks/useSearchScroll';
import type { EmoteMap } from '~/types/emotes';

interface ChatSearchResultsProps {
  total: number;
  start: number;
  newestFirst: boolean;
  orderRevision: number;
  messages: SearchMessage[];
  context: SearchMessage[];
  selectedId: string | null;
  emotes: EmoteMap;
  emptyState: { title: string; description: string } | null;
  onWindow: (start: number, count: number) => void;
  onContext: (id: string | null) => void;
  onSeek: (seconds: number) => void;
  onCopy: (value: string, x: number, y: number) => void;
}

interface ChatSearchResultProps extends Pick<ChatSearchResultsProps, 'emotes' | 'onContext' | 'onSeek' | 'onCopy'> {
  entry: SearchMessage;
  selected: boolean;
  context: SearchMessage[] | null;
}

function useClosingContext(context: SearchMessage[] | null) {
  const [messages, setMessages] = useState(context);
  const closing = context === null && messages !== null;

  // Keep the surrounding messages mounted while their row collapses.
  if (context !== null && context !== messages) setMessages(context);

  useEffect(() => {
    if (!closing) return;
    const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180;
    const timer = window.setTimeout(() => setMessages(null), delay);
    return (): void => window.clearTimeout(timer);
  }, [closing]);

  return { messages, closing };
}

function ChatSearchResult({
  entry,
  selected,
  context,
  emotes,
  onContext,
  onSeek,
  onCopy,
}: ChatSearchResultProps): React.JSX.Element {
  const { messages, closing } = useClosingContext(context);

  return (
    <div>
      <ChatSearchMessage
        entry={entry}
        emotes={emotes}
        selected={selected}
        onSeek={onSeek}
        onCopy={onCopy}
        onContext={onContext}
      />
      {messages && (
        <ChatSearchContext
          messages={messages}
          selectedId={entry.message.id}
          closing={closing}
          emotes={emotes}
          onClose={() => onContext(null)}
          onSeek={onSeek}
          onCopy={onCopy}
        />
      )}
    </div>
  );
}

export function ChatSearchResults({
  total,
  start,
  newestFirst,
  orderRevision,
  messages,
  context,
  selectedId,
  emotes,
  emptyState,
  onWindow,
  onContext,
  onSeek,
  onCopy,
}: ChatSearchResultsProps): React.JSX.Element {
  const { scroller, rows, onScroll, top, bottom } = useSearchScroll(
    total,
    start,
    messages,
    onWindow,
    newestFirst,
    orderRevision,
  );
  const hasContext = selectedId !== null && context.some((entry) => entry.message.id === selectedId);

  return (
    <div className="zenx-search-timeline zenx-search-results" ref={scroller} onScroll={onScroll}>
      {emptyState ? (
        <div className="zenx-search-empty">
          <span className="empty-icon" aria-hidden="true">
            <SearchIcon />
          </span>
          <span className="empty-title">{emptyState.title}</span>
          <span className="empty-description">{emptyState.description}</span>
        </div>
      ) : (
        <>
          <div style={{ height: top }} />
          <div ref={rows}>
            {messages.map((entry) => (
              <ChatSearchResult
                key={entry.message.id}
                entry={entry}
                selected={entry.message.id === selectedId}
                context={selectedId === entry.message.id && hasContext ? context : null}
                emotes={emotes}
                onContext={onContext}
                onSeek={onSeek}
                onCopy={onCopy}
              />
            ))}
          </div>
          <div style={{ height: bottom }} />
        </>
      )}
    </div>
  );
}
